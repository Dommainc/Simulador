-- Lista de gerentes da base para o campo Gerente em Intermediadores.
--
-- Gerente é quem tem 'simulacoes.ver_do_time' e não tem 'ver_todas' nem
-- 'gerenciar_todas' (a mesma regra de gerente_do_meu_time). O perfil de quem
-- chama não lê a tabela profiles de outras pessoas, então a lista sai desta
-- função: devolve só o nome e o id de quem é gerente, nada de e-mail ou CPF.
--
-- Aditiva: não altera tabela nem política. NÃO aplicada ainda.

BEGIN;

CREATE OR REPLACE FUNCTION public.listar_gerentes()
RETURNS TABLE (user_id UUID, full_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND COALESCE(p.is_blocked, FALSE) = FALSE
    AND p.full_name IS NOT NULL
    AND p.full_name <> ''
    AND public.has_permission(p.user_id, 'simulacoes.ver_do_time')
    AND NOT public.has_permission(p.user_id, 'simulacoes.ver_todas')
    AND NOT public.has_permission(p.user_id, 'simulacoes.gerenciar_todas')
  ORDER BY p.full_name;
$$;

COMMENT ON FUNCTION public.listar_gerentes() IS
  'Gerentes da base (nome e id) para escolher no campo Gerente em Intermediadores. '
  'Exige login; não expõe e-mail nem outros dados pessoais.';

REVOKE EXECUTE ON FUNCTION public.listar_gerentes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_gerentes() TO authenticated;

-- Conferência: anônimo não executa; autenticado executa.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.listar_gerentes()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: listar_gerentes acessível sem login.';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.listar_gerentes()', 'EXECUTE') THEN
    RAISE EXCEPTION 'Migração abortada: listar_gerentes sem permissão para logados.';
  END IF;
END $$;

COMMIT;
