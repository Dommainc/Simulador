-- Aviso por e-mail aos aprovadores quando uma simulação é enviada para aprovação.
--
-- O gatilho fica no banco, não no navegador: vale para as três telas que enviam
-- (Resumo do wizard, Meus Registros e painel Administrativo) e não depende de a
-- tela chamar uma função depois.
--
-- Fluxo:
--   1. simulação entra em 'aguardando_aprovacao' → o gatilho grava uma linha
--      'pendente' em notificacoes_email para cada aprovador;
--   2. o gatilho agenda, pelo pg_net, a chamada da função notificar-aprovadores,
--      que envia cada e-mail e marca a linha como 'enviado' ou 'falhou'.
-- Uma falha em qualquer ponto não impede o envio da simulação: o erro vira aviso
-- no log do banco e a linha fica 'pendente' para conferência.
--
-- Interruptor: `ALTER DATABASE postgres SET app.notificacoes_pausadas = 'on'`
-- pausa só o disparo (as linhas pendentes continuam sendo gravadas).

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia, para conferir no fim que nada em simulacoes mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_notificacao AS
SELECT id, status, aprovado_por, aprovado_em, motivo_rejeicao, dados_completos, cliente_nome, valor_venda
FROM public.simulacoes;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Registro dos avisos
-- ════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.notificacoes_email (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simulacao_id  UUID NOT NULL REFERENCES public.simulacoes(id) ON DELETE CASCADE,
  usuario_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  destinatario  TEXT NOT NULL,
  tipo          TEXT NOT NULL CHECK (tipo IN ('envio', 'reenvio')),
  status        TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'enviado', 'falhou')),
  erro          TEXT,
  criado_em     TIMESTAMPTZ NOT NULL DEFAULT now(),
  enviado_em    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS notificacoes_email_por_simulacao ON public.notificacoes_email (simulacao_id);
CREATE INDEX IF NOT EXISTS notificacoes_email_pendentes ON public.notificacoes_email (status) WHERE status = 'pendente';

ALTER TABLE public.notificacoes_email ENABLE ROW LEVEL SECURITY;

-- Leitura só para quem gerencia todas as simulações. Nenhuma escrita por RLS:
-- só o gatilho (SECURITY DEFINER) e a função, com a chave de serviço, gravam.
DROP POLICY IF EXISTS notificacoes_email_leitura ON public.notificacoes_email;
CREATE POLICY notificacoes_email_leitura ON public.notificacoes_email
  FOR SELECT
  USING (public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas'));

-- ════════════════════════════════════════════════════════════════════════
-- 2. Quem recebe: quem pode APROVAR de fato, como a tela de Aprovações decide
--    (perfil com 'simulacoes.aprovar' ou marcação individual de Aprovador).
--    Ficam de fora: contas bloqueadas, sem e-mail e o próprio autor.
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.aprovadores_da_simulacao(p_autor UUID)
RETURNS TABLE (user_id UUID, email TEXT, nome TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.email, p.full_name
  FROM public.profiles p
  WHERE COALESCE(p.is_blocked, FALSE) = FALSE
    AND p.email IS NOT NULL
    AND p.email <> ''
    AND p.user_id IS DISTINCT FROM p_autor
    AND (
      p.is_aprovador = TRUE
      OR EXISTS (
        SELECT 1
        FROM public.usuario_perfil up
        JOIN public.perfil_permissoes pp ON pp.perfil_id = up.perfil_id
        WHERE up.user_id = p.user_id
          AND pp.permissao = 'simulacoes.aprovar'
      )
    );
$$;

-- Quem pode chamar a função por RPC não pode listar e-mails de aprovadores.
REVOKE EXECUTE ON FUNCTION public.aprovadores_da_simulacao(UUID) FROM PUBLIC, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════
-- 3. Gatilho: grava os avisos e agenda o envio
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.notifica_aprovadores_envio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tipo TEXT;
BEGIN
  IF NEW.status IS DISTINCT FROM 'aguardando_aprovacao' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  v_tipo := CASE WHEN TG_OP = 'UPDATE' AND OLD.status = 'rejeitada' THEN 'reenvio' ELSE 'envio' END;

  -- Nada aqui pode impedir o salvamento da simulação.
  BEGIN
    INSERT INTO public.notificacoes_email (simulacao_id, usuario_id, destinatario, tipo)
    SELECT NEW.id, a.user_id, a.email, v_tipo
    FROM public.aprovadores_da_simulacao(NEW.user_id) a;

    IF COALESCE(current_setting('app.notificacoes_pausadas', TRUE), '') <> 'on' THEN
      PERFORM net.http_post(
        url := 'https://zqhpzajznrvfxurakcyx.supabase.co/functions/v1/notificar-aprovadores',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-notificacao-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'notificacao_aprovadores_secret')
        ),
        body := jsonb_build_object('simulacao_id', NEW.id),
        timeout_milliseconds := 30000
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'aviso de aprovação não agendado para a simulação %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.notifica_aprovadores_envio() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notifica_aprovadores ON public.simulacoes;
CREATE TRIGGER trg_notifica_aprovadores
  AFTER INSERT OR UPDATE OF status ON public.simulacoes
  FOR EACH ROW
  WHEN (NEW.status = 'aguardando_aprovacao')
  EXECUTE FUNCTION public.notifica_aprovadores_envio();

-- ════════════════════════════════════════════════════════════════════════
-- 4. Conferência: simulacoes não foi tocada e as proteções estão no lugar
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  mudou integer;
BEGIN
  SELECT count(*) INTO mudou
  FROM _antes_notificacao a
  FULL JOIN public.simulacoes s ON s.id = a.id
  WHERE a.id IS NULL OR s.id IS NULL
     OR a.status IS DISTINCT FROM s.status
     OR a.aprovado_por IS DISTINCT FROM s.aprovado_por
     OR a.aprovado_em IS DISTINCT FROM s.aprovado_em
     OR a.motivo_rejeicao IS DISTINCT FROM s.motivo_rejeicao
     OR a.dados_completos IS DISTINCT FROM s.dados_completos
     OR a.cliente_nome IS DISTINCT FROM s.cliente_nome
     OR a.valor_venda IS DISTINCT FROM s.valor_venda;
  IF mudou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % simulação(ões) mudaram.', mudou;
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.notificacoes_email'::regclass) THEN
    RAISE EXCEPTION 'Migração abortada: RLS desligado em notificacoes_email.';
  END IF;

  IF has_function_privilege('anon', 'public.aprovadores_da_simulacao(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.aprovadores_da_simulacao(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: aprovadores_da_simulacao acessível por RPC.';
  END IF;
END $$;

COMMIT;
