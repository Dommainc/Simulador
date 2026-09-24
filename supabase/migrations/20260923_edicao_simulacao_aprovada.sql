-- Simulação aprovada não pode mais ser editada por quem a criou.
--
-- Achado em produção: o dono da simulação conseguia reabri-la em Meus Registros,
-- alterar valores e salvar mesmo depois da aprovação. O trigger de transição só
-- vigiava a mudança de STATUS; um UPDATE que não tocava em status (foi o que a
-- tela de salvar fazia) passava direto, e a policy de UPDATE deixa o dono
-- atualizar a própria linha. A aprovação passava a valer para um conteúdo que o
-- aprovador nunca viu.
--
-- Agora, enquanto a simulação está 'aprovada':
--   * o conteúdo (cliente, imóvel, valores, fluxo) só muda para quem tem a
--     permissão nova `simulacoes.editar_aprovada`;
--   * sair de 'aprovada' continua sendo decisão de quem aprova/gerencia (o
--     mesmo critério de antes) — o autor não consegue "desaprovar" a própria
--     simulação para depois editá-la.
--
-- A permissão nasce só nos perfis que já tinham `simulacoes.gerenciar_todas`
-- (hoje, o Administrador): quem editava qualquer simulação continua podendo, e
-- ninguém mais ganha nada. Corretor não recebe — o perfil é fixo e nunca a tem.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia de quem edita simulação alheia hoje
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_edicao_aprovada AS
SELECT
  u.id AS user_id,
  public.has_permission(u.id, 'simulacoes.gerenciar_todas') AS tinha_gerenciar_todas
FROM auth.users u;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Catálogo
-- ════════════════════════════════════════════════════════════════════════
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('simulacoes.editar_aprovada', 'Simulações', 'Editar simulação já aprovada',
   'Alterar os dados de uma simulação depois de aprovada. Sem esta permissão, a simulação aprovada fica somente leitura, inclusive para quem a criou.', 36)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo,
      rotulo = EXCLUDED.rotulo,
      descricao = EXCLUDED.descricao,
      ordem = EXCLUDED.ordem;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT DISTINCT pp.perfil_id, 'simulacoes.editar_aprovada'
FROM public.perfil_permissoes pp
WHERE pp.permissao = 'simulacoes.gerenciar_todas'
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Trigger: congela o conteúdo da simulação aprovada
-- ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.checa_transicao_status_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pode_decidir boolean;
  pode_editar_aprovada boolean;
BEGIN
  -- auth.uid() nulo é a chave de serviço (funções do servidor, migrations).
  pode_editar_aprovada :=
    auth.uid() IS NULL
    OR public.has_permission(auth.uid(), 'simulacoes.editar_aprovada');

  IF OLD.status = 'aprovada' AND NOT pode_editar_aprovada THEN
    IF NEW.dados_completos  IS DISTINCT FROM OLD.dados_completos
       OR NEW.cliente_nome     IS DISTINCT FROM OLD.cliente_nome
       OR NEW.empreendimento   IS DISTINCT FROM OLD.empreendimento
       OR NEW.valor_venda      IS DISTINCT FROM OLD.valor_venda
       OR NEW.pro_soluto_final IS DISTINCT FROM OLD.pro_soluto_final
       OR NEW.user_id          IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Simulação aprovada não pode ser editada. Duplique a simulação para criar uma nova versão.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.aprovado_por IS NOT DISTINCT FROM OLD.aprovado_por
     AND NEW.motivo_rejeicao IS NOT DISTINCT FROM OLD.motivo_rejeicao THEN
    RETURN NEW;
  END IF;

  pode_decidir :=
    auth.uid() IS NULL
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    OR public.pode_aprovar(auth.uid())
    OR (
      public.has_permission(auth.uid(), 'simulacoes.ver_do_time')
      AND public.gerente_ve_simulacao(auth.uid(), NEW.user_id)
    );

  IF NOT pode_decidir THEN
    IF NEW.status IN ('aprovada', 'rejeitada') THEN
      RAISE EXCEPTION 'Apenas quem tem permissão de aprovar pode aprovar ou rejeitar uma simulação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NEW.aprovado_por IS NOT NULL THEN
      RAISE EXCEPTION 'O registro de quem aprovou não pode ser preenchido pelo autor da simulação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- Sem esta trava, o autor "desaprovava" a própria simulação (voltava para
    -- rascunho ou aguardando) e a editava em seguida.
    IF OLD.status = 'aprovada' AND NEW.status IS DISTINCT FROM 'aprovada' AND NOT pode_editar_aprovada THEN
      RAISE EXCEPTION 'Simulação aprovada não pode voltar ao rascunho por quem a criou. Peça a quem aprova para rejeitá-la, ou duplique a simulação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  faltou INTEGER;
  sobrou INTEGER;
BEGIN
  -- Quem gerenciava qualquer simulação continua podendo editar a aprovada.
  SELECT count(*) INTO faltou
  FROM _antes_edicao_aprovada a
  WHERE a.tinha_gerenciar_todas
    AND NOT public.has_permission(a.user_id, 'simulacoes.editar_aprovada');
  IF faltou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % pessoa(s) com gerenciar_todas ficaram sem editar_aprovada.', faltou;
  END IF;

  -- E ninguém mais ganhou a permissão.
  SELECT count(*) INTO sobrou
  FROM _antes_edicao_aprovada a
  WHERE NOT a.tinha_gerenciar_todas
    AND public.has_permission(a.user_id, 'simulacoes.editar_aprovada');
  IF sobrou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % pessoa(s) sem gerenciar_todas ganharam editar_aprovada.', sobrou;
  END IF;
END $$;

COMMIT;
