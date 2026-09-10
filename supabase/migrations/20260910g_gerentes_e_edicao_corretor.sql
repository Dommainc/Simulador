-- Termina o vínculo gerente↔time e dá base para o gerente automático em
-- Intermediadores.
--
-- Desenho em
-- docs/superpowers/specs/2026-09-10-cadastro-corretor-e-vinculo-gerente-design.md

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Permissão nova: decidir o vínculo de um gerente é mais sensível que só
--    ver a fila da sincronização — reatribui quem enxerga os dados pessoais
--    dos clientes de um time inteiro. Mesma separação já aplicada à fila de
--    bloqueios (sincronizacao.executar vs. sincronizacao.decidir_bloqueios).
-- ════════════════════════════════════════════════════════════════════════
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('sincronizacao.vincular_gerentes', 'Administração', 'Vincular gerentes a times',
   'Na fila "Gerentes no CVCRM", apontar qual conta do simulador é cada gerente detectado — o que decide quem passa a ver os dados de um time inteiro — e marcar detecções como resolvidas ou ignoradas.', 133)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo, rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao, ordem = EXCLUDED.ordem;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'sincronizacao.vincular_gerentes' FROM public.perfis_acesso WHERE nome = 'Administrador'
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 2. gerente_do_meu_time(): só o nome, só do próprio time
-- ════════════════════════════════════════════════════════════════════════
--
-- Um corretor comum não tem permissão de RLS para ler o cadastro de outra
-- pessoa (profiles_leitura exige ver_do_time/ver_todas, que ele não tem).
-- Esta função é a porta estreita para o único dado que a etapa Intermediadores
-- precisa: o nome de quem gerencia o mesmo time. Nunca e-mail, telefone ou
-- qualquer outra coluna, e nunca o time de outra pessoa — usa auth.uid()
-- internamente, não aceita parâmetro.
CREATE OR REPLACE FUNCTION public.gerente_do_meu_time()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- Mais de um gerente no mesmo time: junta os nomes em vez de escolher um
  -- arbitrariamente. É também o que mantém esta função honesta no meio-tempo
  -- de uma troca de vínculo (etapa 2 do desenho) — a conta antiga não é
  -- desvinculada automaticamente, então por um tempo pode haver duas.
  SELECT string_agg(g.full_name, ', ' ORDER BY g.full_name)
  FROM public.profiles eu
  JOIN public.profiles g
    ON g.cvcrm_idtime = eu.cvcrm_idtime AND g.user_id <> eu.user_id
  JOIN public.usuario_perfil up ON up.user_id = g.user_id
  JOIN public.perfis_acesso pa ON pa.id = up.perfil_id
  WHERE eu.user_id = auth.uid()
    AND eu.cvcrm_idtime IS NOT NULL
    AND pa.nome = 'Gerente';
$$;

COMMENT ON FUNCTION public.gerente_do_meu_time() IS
  'Nome de quem tem perfil Gerente no mesmo time (cvcrm_idtime) de quem está '
  'logado. Usada para pré-preencher o campo Gerente em Intermediadores. '
  'Devolve NULL quando não há time, não há gerente vinculado, ou quem chama '
  'não tem cvcrm_idtime.';

COMMIT;
