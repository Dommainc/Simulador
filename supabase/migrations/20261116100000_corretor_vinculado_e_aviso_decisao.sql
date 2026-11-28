-- Corretor vinculado à simulação e aviso por e-mail de aprovação/reprovação.
--
-- Tudo aqui é aditivo: o site em produção continua funcionando igual.
--   1. simulacoes.corretor_user_id: o corretor da venda. Ele passa a VER a
--      simulação (leitura); editar, enviar, cancelar e excluir não mudam.
--   2. Trava: só aceita vincular o próprio autor, um corretor do mesmo time do
--      autor (cvcrm_idtime) ou, para quem gerencia todas, qualquer corretor.
--   3. nomes_participantes(): o corretor lê só o NOME de quem criou ou foi
--      vinculado às simulações que ele enxerga (a tabela profiles continua fechada).
--   4. Aviso de decisão: quando a simulação vira 'aprovada' ou 'rejeitada', grava
--      um aviso para o autor e para o corretor vinculado e chama a função
--      notificar-decisao. Interruptor em notificacoes_config:
--        chave 'decisao_modo'           'desligado' (padrão) | 'teste' | 'ligado'
--        chave 'decisao_somente_email'  'a@x.com,b@x.com'  (usada no modo 'teste')
--      Ligar o teste:
--        INSERT INTO notificacoes_config (chave, valor) VALUES ('decisao_modo', 'teste')
--          ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now();
--        INSERT INTO notificacoes_config (chave, valor) VALUES ('decisao_somente_email', 'voce@dommainc.com.br')
--          ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now();
--      Ligar para todos: valor 'ligado' em decisao_modo.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia, para conferir no fim que nada em simulacoes mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_corretor AS
SELECT id, user_id, status, aprovado_por, aprovado_em, motivo_rejeicao, dados_completos
FROM public.simulacoes;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Coluna do corretor vinculado
-- ════════════════════════════════════════════════════════════════════════
ALTER TABLE public.simulacoes
  ADD COLUMN IF NOT EXISTS corretor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_simulacoes_corretor_user_id
  ON public.simulacoes (corretor_user_id)
  WHERE corretor_user_id IS NOT NULL;

COMMENT ON COLUMN public.simulacoes.corretor_user_id IS
  'Corretor da venda. Vê a simulação (somente leitura) mesmo sem ser o autor.';

-- Leitura: a regra atual + o corretor vinculado. Update e delete NÃO mudam.
ALTER POLICY simulacoes_select ON public.simulacoes USING ((
  (auth.uid() = user_id)
  OR (auth.uid() = corretor_user_id)
  OR (select has_permission(auth.uid(), 'simulacoes.ver_todas'::text))
  OR (select has_permission(auth.uid(), 'simulacoes.gerenciar_todas'::text))
  OR pode_aprovar(auth.uid())
  OR ((select has_permission(auth.uid(), 'simulacoes.ver_do_time'::text)) AND gerente_ve_simulacao(auth.uid(), user_id))
));

-- ════════════════════════════════════════════════════════════════════════
-- 2. Trava do vínculo
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.checa_corretor_vinculado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_time_autor    TEXT;
  v_time_corretor TEXT;
BEGIN
  IF NEW.corretor_user_id IS NULL OR NEW.corretor_user_id = NEW.user_id THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.corretor_user_id IS NOT DISTINCT FROM OLD.corretor_user_id THEN
    RETURN NEW;
  END IF;
  IF public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas') THEN
    RETURN NEW;
  END IF;

  SELECT cvcrm_idtime INTO v_time_autor    FROM public.profiles WHERE user_id = NEW.user_id;
  SELECT cvcrm_idtime INTO v_time_corretor FROM public.profiles WHERE user_id = NEW.corretor_user_id;

  IF v_time_autor IS NOT NULL AND v_time_autor <> '' AND v_time_autor = v_time_corretor THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'O corretor escolhido não pertence ao time de quem criou a simulação.'
    USING ERRCODE = 'check_violation';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.checa_corretor_vinculado() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_checa_corretor_vinculado ON public.simulacoes;
CREATE TRIGGER trg_checa_corretor_vinculado
  BEFORE INSERT OR UPDATE OF corretor_user_id ON public.simulacoes
  FOR EACH ROW
  EXECUTE FUNCTION public.checa_corretor_vinculado();

-- ════════════════════════════════════════════════════════════════════════
-- 3. Nomes de quem criou / foi vinculado, para quem não lê profiles
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.nomes_participantes(p_ids UUID[])
RETURNS TABLE (user_id UUID, full_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name
  FROM public.profiles p
  WHERE p.user_id = ANY (p_ids)
    AND EXISTS (
      SELECT 1 FROM public.simulacoes s
      WHERE (s.user_id = auth.uid() OR s.corretor_user_id = auth.uid())
        AND (s.user_id = p.user_id OR s.corretor_user_id = p.user_id)
    );
$$;

REVOKE EXECUTE ON FUNCTION public.nomes_participantes(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nomes_participantes(UUID[]) TO authenticated;

-- ════════════════════════════════════════════════════════════════════════
-- 4. Aviso de decisão (aprovada / rejeitada)
-- ════════════════════════════════════════════════════════════════════════
ALTER TABLE public.notificacoes_email DROP CONSTRAINT IF EXISTS notificacoes_email_tipo_check;
ALTER TABLE public.notificacoes_email ADD CONSTRAINT notificacoes_email_tipo_check
  CHECK (tipo IN ('envio', 'reenvio', 'aprovada', 'rejeitada'));

-- Quem decidiu (aprovador ou quem reprovou), para o texto do e-mail.
ALTER TABLE public.notificacoes_email
  ADD COLUMN IF NOT EXISTS decidido_por UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Autor e corretor vinculado, sem repetir, sem contas bloqueadas ou sem e-mail,
-- respeitando o interruptor.
CREATE OR REPLACE FUNCTION public.destinatarios_decisao(p_autor UUID, p_corretor UUID)
RETURNS TABLE (user_id UUID, email TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH modo AS (
    SELECT COALESCE((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'decisao_modo'), 'desligado') AS valor
  ), lista AS (
    SELECT string_to_array(
      lower(replace(COALESCE((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'decisao_somente_email'), ''), ' ', '')),
      ','
    ) AS emails
  )
  SELECT DISTINCT p.user_id, p.email
  FROM public.profiles p, modo, lista
  WHERE p.user_id IN (p_autor, p_corretor)
    AND COALESCE(p.is_blocked, FALSE) = FALSE
    AND p.email IS NOT NULL
    AND p.email <> ''
    AND (
      modo.valor = 'ligado'
      OR (modo.valor = 'teste' AND lower(p.email) = ANY (lista.emails))
    );
$$;

REVOKE EXECUTE ON FUNCTION public.destinatarios_decisao(UUID, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notifica_decisao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qtd INTEGER;
BEGIN
  IF NEW.status NOT IN ('aprovada', 'rejeitada') OR OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  -- Nada aqui pode impedir a aprovação ou a reprovação.
  BEGIN
    INSERT INTO public.notificacoes_email (simulacao_id, usuario_id, destinatario, tipo, decidido_por)
    SELECT NEW.id, d.user_id, d.email, NEW.status, auth.uid()
    FROM public.destinatarios_decisao(NEW.user_id, NEW.corretor_user_id) d;
    GET DIAGNOSTICS v_qtd = ROW_COUNT;

    IF v_qtd > 0
       AND COALESCE((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'pausado'), '') <> 'on' THEN
      PERFORM net.http_post(
        url := 'https://zqhpzajznrvfxurakcyx.supabase.co/functions/v1/notificar-decisao',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-notificacao-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notificacao_aprovadores_secret')
        ),
        body := jsonb_build_object('simulacao_id', NEW.id),
        timeout_milliseconds := 30000
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'aviso de decisão não agendado para a simulação %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notifica_decisao() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notifica_decisao ON public.simulacoes;
CREATE TRIGGER trg_notifica_decisao
  AFTER UPDATE OF status ON public.simulacoes
  FOR EACH ROW
  WHEN (NEW.status IN ('aprovada', 'rejeitada'))
  EXECUTE FUNCTION public.notifica_decisao();

-- Começa desligado.
INSERT INTO public.notificacoes_config (chave, valor)
VALUES ('decisao_modo', 'desligado')
ON CONFLICT (chave) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 5. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  mudou integer;
BEGIN
  SELECT count(*) INTO mudou
  FROM _antes_corretor a
  FULL JOIN public.simulacoes s ON s.id = a.id
  WHERE a.id IS NULL OR s.id IS NULL
     OR a.user_id IS DISTINCT FROM s.user_id
     OR a.status IS DISTINCT FROM s.status
     OR a.aprovado_por IS DISTINCT FROM s.aprovado_por
     OR a.aprovado_em IS DISTINCT FROM s.aprovado_em
     OR a.motivo_rejeicao IS DISTINCT FROM s.motivo_rejeicao
     OR a.dados_completos IS DISTINCT FROM s.dados_completos
     OR s.corretor_user_id IS NOT NULL;
  IF mudou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % simulação(ões) mudaram.', mudou;
  END IF;

  IF has_function_privilege('authenticated', 'public.destinatarios_decisao(uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.destinatarios_decisao(uuid, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: destinatarios_decisao acessível por RPC.';
  END IF;

  IF has_function_privilege('anon', 'public.nomes_participantes(uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: nomes_participantes acessível sem login.';
  END IF;
END $$;

COMMIT;
