-- Gerente do time de um corretor específico (o corretor vinculado à simulação,
-- vindo do pré-cadastro). Mesma regra de gerente_do_meu_time(), mas recebe o
-- corretor como parâmetro: quem cria a simulação nem sempre enxerga o perfil do
-- corretor vinculado (RLS de profiles), então a leitura fica dentro da função.
--
-- Devolve só os nomes de quem acompanha o mesmo time (cvcrm_idtime), sem ver
-- tudo. NULL quando o corretor não tem time ou não há gerente de time.

CREATE OR REPLACE FUNCTION public.gerente_do_corretor(_corretor uuid)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT string_agg(g.full_name, ', ' ORDER BY g.full_name)
  FROM public.profiles c
  JOIN public.profiles g
    ON g.cvcrm_idtime = c.cvcrm_idtime AND g.user_id <> c.user_id
  WHERE c.user_id = _corretor
    AND c.cvcrm_idtime IS NOT NULL
    AND public.has_permission(g.user_id, 'simulacoes.ver_do_time')
    AND NOT public.has_permission(g.user_id, 'simulacoes.ver_todas')
    AND NOT public.has_permission(g.user_id, 'simulacoes.gerenciar_todas');
$$;

COMMENT ON FUNCTION public.gerente_do_corretor(uuid) IS
  'Nome de quem acompanha o time (cvcrm_idtime) do corretor informado, identificado '
  'pela permissão simulacoes.ver_do_time sem ver_todas/gerenciar_todas. Usada para '
  'preencher o Gerente quando o corretor vinculado é escolhido ou vem do pré-cadastro.';

REVOKE EXECUTE ON FUNCTION public.gerente_do_corretor(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gerente_do_corretor(uuid) TO authenticated;
