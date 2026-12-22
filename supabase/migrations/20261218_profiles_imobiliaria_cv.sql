-- Imobiliária do corretor no CV, para o campo Imobiliária em Intermediadores.
--
-- HOUSE (imobiliária MAD): o campo vem preenchido e travado com a imobiliária
-- do corretor. IMOB (as demais): o campo vira lista com busca das imobiliárias
-- que aparecem nos corretores sincronizados do CV.
--
-- Também lista todos os corretores para quem vê todas as simulações (diretoria),
-- no campo Corretor: o perfil de quem chama não lê profiles de outras pessoas.
--
-- Aditiva: duas colunas novas em profiles (preenchidas pela sincronização de
-- corretores, cv-crm-sync) e três funções de leitura. Não altera política.
-- NÃO aplicada ainda: aplicar antes de publicar a cv-crm-sync nova.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS cvcrm_imobiliaria_id TEXT,
  ADD COLUMN IF NOT EXISTS cvcrm_imobiliaria_nome TEXT;

COMMENT ON COLUMN public.profiles.cvcrm_imobiliaria_id IS
  'idimobiliaria do corretor no CV CRM (sincronização de corretores).';
COMMENT ON COLUMN public.profiles.cvcrm_imobiliaria_nome IS
  'Nome fantasia da imobiliária do corretor no CV CRM (sincronização de corretores).';

-- Imobiliária de um corretor: só o nome, nada de dado pessoal.
CREATE OR REPLACE FUNCTION public.imobiliaria_do_corretor(p_user_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.cvcrm_imobiliaria_nome
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.user_id = p_user_id;
$$;

-- Imobiliárias conhecidas (dos corretores sincronizados), sem repetição.
CREATE OR REPLACE FUNCTION public.listar_imobiliarias_cv()
RETURNS TABLE (nome TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT btrim(p.cvcrm_imobiliaria_nome) AS nome
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.cvcrm_imobiliaria_nome IS NOT NULL
    AND btrim(p.cvcrm_imobiliaria_nome) <> ''
  ORDER BY 1;
$$;

-- Todos os corretores ativos (nome e id), só para quem vê todas as simulações.
CREATE OR REPLACE FUNCTION public.listar_corretores()
RETURNS TABLE (user_id UUID, full_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND (public.has_permission(auth.uid(), 'simulacoes.ver_todas')
         OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas'))
    AND p.cvcrm_corretor_id IS NOT NULL
    AND COALESCE(p.is_blocked, FALSE) = FALSE
    AND p.full_name IS NOT NULL
    AND p.full_name <> ''
  ORDER BY p.full_name;
$$;

REVOKE EXECUTE ON FUNCTION public.imobiliaria_do_corretor(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.listar_imobiliarias_cv() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.listar_corretores() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.imobiliaria_do_corretor(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_imobiliarias_cv() TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_corretores() TO authenticated;

COMMIT;
