-- Aviso de simulação enviada para aprovação, configurável por usuário.
--
-- Substitui o "modo de teste" global (notificacoes_config.somente_email) como forma
-- normal de escolher quem recebe: cada aprovador tem a opção no cadastro, no painel
-- administrativo (Usuários). O padrão é TRUE — quem pode aprovar recebe o aviso até
-- alguém desligar. Quem NÃO pode aprovar não recebe, com a opção ligada ou não: a
-- opção só restringe, nunca concede (a seleção continua exigindo poder aprovar).
--
-- Só quem gerencia usuários altera a coluna: ela entra na guarda de colunas de
-- acesso, para um usuário comum não ligar nem desligar o aviso pela API.

BEGIN;

CREATE TEMP TABLE _antes_aviso AS
SELECT id, status, aprovado_por, aprovado_em, motivo_rejeicao, dados_completos, cliente_nome, valor_venda
FROM public.simulacoes;

CREATE TEMP TABLE _antes_aviso_profiles AS
SELECT user_id, email, is_blocked, is_aprovador, cvcrm_idtime FROM public.profiles;

-- Quantos receberiam o aviso hoje, para conferir que o padrão não muda ninguém.
CREATE TEMP TABLE _antes_aviso_qtd AS
SELECT count(*)::int AS qtd FROM public.aprovadores_da_simulacao(NULL);

-- ════════════════════════════════════════════════════════════════════════
-- 1. Coluna
-- ════════════════════════════════════════════════════════════════════════
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS recebe_aviso_aprovacao BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.profiles.recebe_aviso_aprovacao IS
  'Recebe o e-mail de simulação enviada para aprovação. Só vale para quem pode aprovar; '
  'editável apenas por quem gerencia usuários (ver protege_colunas_de_acesso).';

-- ════════════════════════════════════════════════════════════════════════
-- 2. Guarda de colunas: a nova coluna só muda por quem gerencia usuários
--    (mesma função da etapa 2 de perfis, com a coluna acrescentada)
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.protege_colunas_de_acesso()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Sem sessão = chave de serviço (sincronização, edge functions).
  IF auth.uid() IS NULL OR public.has_permission(auth.uid(), 'usuarios.gerenciar') THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id                  IS DISTINCT FROM OLD.user_id
     OR NEW.email                 IS DISTINCT FROM OLD.email
     OR NEW.is_blocked            IS DISTINCT FROM OLD.is_blocked
     OR NEW.is_aprovador          IS DISTINCT FROM OLD.is_aprovador
     OR NEW.recebe_aviso_aprovacao IS DISTINCT FROM OLD.recebe_aviso_aprovacao
     OR NEW.cvcrm_corretor_id     IS DISTINCT FROM OLD.cvcrm_corretor_id
     OR NEW.cvcrm_idtime          IS DISTINCT FROM OLD.cvcrm_idtime
     OR NEW.cvcrm_time_nome       IS DISTINCT FROM OLD.cvcrm_time_nome
     OR NEW.cvcrm_sincronizado_em IS DISTINCT FROM OLD.cvcrm_sincronizado_em THEN
    RAISE EXCEPTION 'E-mail, bloqueio e vínculos com o CVCRM só podem ser alterados por quem gerencia usuários.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 3. Quem recebe: pode aprovar E tem a opção ligada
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
    AND p.recebe_aviso_aprovacao = TRUE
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
-- 4. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  mudou integer;
  antes integer;
  depois integer;
BEGIN
  SELECT count(*) INTO mudou
  FROM _antes_aviso a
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

  SELECT count(*) INTO mudou
  FROM _antes_aviso_profiles a
  FULL JOIN public.profiles p ON p.user_id = a.user_id
  WHERE a.user_id IS NULL OR p.user_id IS NULL
     OR a.email IS DISTINCT FROM p.email
     OR a.is_blocked IS DISTINCT FROM p.is_blocked
     OR a.is_aprovador IS DISTINCT FROM p.is_aprovador
     OR a.cvcrm_idtime IS DISTINCT FROM p.cvcrm_idtime;
  IF mudou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % perfil(is) mudaram.', mudou;
  END IF;

  -- O padrão (ligado) não pode mudar quem recebe o aviso hoje.
  SELECT qtd INTO antes FROM _antes_aviso_qtd;
  SELECT count(*) INTO depois FROM public.aprovadores_da_simulacao(NULL);
  IF antes <> depois THEN
    RAISE EXCEPTION 'Migração abortada: destinatários mudaram de % para %.', antes, depois;
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE recebe_aviso_aprovacao IS DISTINCT FROM TRUE) THEN
    RAISE EXCEPTION 'Migração abortada: perfil existente ficou com o aviso desligado.';
  END IF;

  IF has_function_privilege('anon', 'public.aprovadores_da_simulacao(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.aprovadores_da_simulacao(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: aprovadores_da_simulacao acessível por RPC.';
  END IF;

  IF pg_get_functiondef('public.protege_colunas_de_acesso()'::regprocedure) NOT LIKE '%recebe_aviso_aprovacao%' THEN
    RAISE EXCEPTION 'Migração abortada: a guarda de colunas não cobre recebe_aviso_aprovacao.';
  END IF;
END $$;

COMMIT;
