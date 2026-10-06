-- Ver o histórico de aprovação passa a ser uma permissão dos perfis de acesso.
--
-- Antes, o histórico seguia a visibilidade da simulação: quem enxergava a
-- simulação (inclusive o corretor dono) enxergava o histórico. Agora só quem tem
-- `simulacoes.ver_historico` no perfil lê, e o perfil Corretor (permissões
-- fixas) nunca a tem.
--
-- A permissão nasce só nos perfis que já aprovam ou gerenciam simulações (hoje, o
-- Administrador). Os demais recebem pela tela de Perfis, se o administrador quiser.
-- Mexe apenas na policy de leitura da tabela de histórico criada na migration
-- anterior; nada em `simulacoes`.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Catálogo
-- ════════════════════════════════════════════════════════════════════════
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('simulacoes.ver_historico', 'Simulações', 'Ver histórico de aprovação',
   'Abrir o histórico de cada simulação: quem enviou, aprovou ou rejeitou, quando e o motivo. Vale para as simulações que a pessoa já enxerga.', 37)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo,
      rotulo = EXCLUDED.rotulo,
      descricao = EXCLUDED.descricao,
      ordem = EXCLUDED.ordem;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT DISTINCT pp.perfil_id, 'simulacoes.ver_historico'
FROM public.perfil_permissoes pp
JOIN public.perfis_acesso pa ON pa.id = pp.perfil_id
WHERE pp.permissao IN ('simulacoes.aprovar', 'simulacoes.gerenciar_todas')
  AND pa.permissoes_fixas = FALSE
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Leitura do histórico: exige a permissão
-- ════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "simulacao_historico_leitura" ON public.simulacao_historico;
CREATE POLICY "simulacao_historico_leitura" ON public.simulacao_historico
  FOR SELECT
  USING (
    public.has_permission(auth.uid(), 'simulacoes.ver_historico')
    AND (
      EXISTS (SELECT 1 FROM public.simulacoes s WHERE s.id = simulacao_historico.simulacao_id)
      OR public.has_permission(auth.uid(), 'simulacoes.ver_todas')
      OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    )
  );

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  corretor_com INTEGER;
  sem_aprovar  INTEGER;
BEGIN
  -- O perfil Corretor nunca recebe a permissão.
  SELECT count(*) INTO corretor_com
  FROM public.perfil_permissoes pp
  JOIN public.perfis_acesso pa ON pa.id = pp.perfil_id
  WHERE pp.permissao = 'simulacoes.ver_historico' AND pa.permissoes_fixas = TRUE;
  IF corretor_com > 0 THEN
    RAISE EXCEPTION 'Migração abortada: o perfil Corretor recebeu simulacoes.ver_historico.';
  END IF;

  -- Só perfis que já aprovavam ou gerenciavam simulações a receberam.
  SELECT count(*) INTO sem_aprovar
  FROM public.perfil_permissoes pp
  WHERE pp.permissao = 'simulacoes.ver_historico'
    AND NOT EXISTS (
      SELECT 1 FROM public.perfil_permissoes o
      WHERE o.perfil_id = pp.perfil_id
        AND o.permissao IN ('simulacoes.aprovar', 'simulacoes.gerenciar_todas')
    );
  IF sem_aprovar > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % perfil(is) receberam a permissão sem aprovar nem gerenciar simulações.', sem_aprovar;
  END IF;
END $$;

COMMIT;
