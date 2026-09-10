-- Corrige gerente_do_meu_time(): identificava "é gerente" pelo NOME do
-- perfil ('Gerente'), e não pela permissão. Quebrou hoje mesmo, na prática,
-- quando o perfil foi renomeado para "Gerente House" pela própria aba Perfis
-- — a peça exata que existe para permitir esse tipo de mudança. Uma função
-- que existe para servir a nomes livres não pode depender de um nome fixo.
--
-- A identidade certa já existe em outro lugar do sistema: "acompanha o time,
-- sem ver tudo" é exatamente `simulacoes.ver_do_time` sem `ver_todas` nem
-- `gerenciar_todas` — a mesma regra que AppSidebar/AdminUsuarios/MeusRegistros
-- já usam (escopoDeSimulacoes/acompanhaTime) para decidir quem é "gerente de
-- time" na interface. gerente_do_meu_time() passa a perguntar a mesma coisa,
-- e sobrevive a qualquer nome que a pessoa der ao perfil no futuro.

BEGIN;

CREATE OR REPLACE FUNCTION public.gerente_do_meu_time()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT string_agg(g.full_name, ', ' ORDER BY g.full_name)
  FROM public.profiles eu
  JOIN public.profiles g
    ON g.cvcrm_idtime = eu.cvcrm_idtime AND g.user_id <> eu.user_id
  WHERE eu.user_id = auth.uid()
    AND eu.cvcrm_idtime IS NOT NULL
    AND public.has_permission(g.user_id, 'simulacoes.ver_do_time')
    AND NOT public.has_permission(g.user_id, 'simulacoes.ver_todas')
    AND NOT public.has_permission(g.user_id, 'simulacoes.gerenciar_todas');
$$;

COMMENT ON FUNCTION public.gerente_do_meu_time() IS
  'Nome de quem acompanha o mesmo time (cvcrm_idtime) de quem está logado, '
  'identificado por ter simulacoes.ver_do_time sem ver_todas/gerenciar_todas '
  '— não pelo nome do perfil, que é livre. Usada para pré-preencher o campo '
  'Gerente em Intermediadores. Devolve NULL quando não há time, ninguém com '
  'esse perfil de acesso no time, ou quem chama não tem cvcrm_idtime.';

COMMIT;
