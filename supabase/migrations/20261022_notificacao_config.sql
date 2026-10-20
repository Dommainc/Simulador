-- Interruptores do aviso aos aprovadores, em tabela (valem na hora).
--
-- A migração anterior usava `ALTER DATABASE ... SET app.notificacoes_pausadas`, que
-- só vale para conexões NOVAS: conexões já abertas (pooler, PostgREST) continuariam
-- com o valor antigo e o aviso sairia para todos mesmo com o modo de teste ligado.
-- Aqui os interruptores ficam em notificacoes_config e são lidos a cada envio.
--
--   chave 'pausado'       valor 'on'                → nenhum e-mail sai (os avisos ficam 'pendente')
--   chave 'somente_email' valor 'a@x.com,b@x.com'   → só esses e-mails entram como destinatários
--
-- Sem linha (ou valor vazio) = comportamento normal: todos os aprovadores.
-- Ligar o modo de teste:  INSERT INTO notificacoes_config (chave, valor) VALUES ('somente_email', 'fulano@x.com');
-- Desligar:               DELETE FROM notificacoes_config WHERE chave = 'somente_email';

BEGIN;

CREATE TEMP TABLE _antes_notif_config AS
SELECT id, status, aprovado_por, aprovado_em, motivo_rejeicao, dados_completos, cliente_nome, valor_venda
FROM public.simulacoes;

CREATE TABLE IF NOT EXISTS public.notificacoes_config (
  chave         TEXT PRIMARY KEY,
  valor         TEXT NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notificacoes_config ENABLE ROW LEVEL SECURITY;

-- Leitura só para quem gerencia todas as simulações; ninguém escreve por RLS
-- (a configuração é mudada por SQL, por quem administra o banco).
DROP POLICY IF EXISTS notificacoes_config_leitura ON public.notificacoes_config;
CREATE POLICY notificacoes_config_leitura ON public.notificacoes_config
  FOR SELECT
  USING (public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas'));

-- ════════════════════════════════════════════════════════════════════════
-- Quem recebe: igual à versão anterior, mais o filtro 'somente_email'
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
    )
    AND (
      COALESCE((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'somente_email'), '') = ''
      OR lower(p.email) = ANY (
        string_to_array(
          lower(replace((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'somente_email'), ' ', '')),
          ','
        )
      )
    );
$$;

REVOKE EXECUTE ON FUNCTION public.aprovadores_da_simulacao(UUID) FROM PUBLIC, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════
-- Gatilho: mesma lógica, com a pausa lida da tabela (e ainda da configuração de
-- sessão `app.notificacoes_pausadas`, usada nos testes do próprio banco)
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

    IF COALESCE(current_setting('app.notificacoes_pausadas', TRUE), '') <> 'on'
       AND COALESCE((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'pausado'), '') <> 'on' THEN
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

DO $$
DECLARE
  mudou integer;
BEGIN
  SELECT count(*) INTO mudou
  FROM _antes_notif_config a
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

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.notificacoes_config'::regclass) THEN
    RAISE EXCEPTION 'Migração abortada: RLS desligado em notificacoes_config.';
  END IF;

  IF has_function_privilege('anon', 'public.aprovadores_da_simulacao(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.aprovadores_da_simulacao(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: aprovadores_da_simulacao acessível por RPC.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_notifica_aprovadores') THEN
    RAISE EXCEPTION 'Migração abortada: gatilho trg_notifica_aprovadores ausente.';
  END IF;
END $$;

COMMIT;
