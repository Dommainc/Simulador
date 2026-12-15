-- Quem aprova pode ajustar as entradas do fluxo na própria tela de Aprovações.
--
-- Regra da trava (20261008): enquanto a simulação aguarda aprovação, o conteúdo só
-- muda para quem tem `simulacoes.editar_aprovada`. Aqui abrimos uma exceção estreita:
-- quem pode aprovar pode alterar SOMENTE `dados_completos.flow` e já aprovar na mesma
-- gravação, desde que:
--   • o status passe de 'aguardando_aprovacao' para 'aprovada';
--   • quem aprova seja o usuário logado (aprovado_por = auth.uid());
--   • nenhuma outra coluna mude (cliente, empreendimento, valor, pró-soluto, dono);
--   • o restante de dados_completos (tudo fora de 'flow') fique igual;
--   • quando o fluxo muda, a soma das entradas feche no pró-soluto total
--     (pro_soluto_final), com tolerância de 1 centavo.
-- Não há edição solta: ou aprova com o ajuste, ou não grava nada.

BEGIN;

CREATE OR REPLACE FUNCTION public.checa_transicao_status_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pode_decidir boolean;
  pode_editar_aprovada boolean;
  aprova_ajustando_fluxo boolean;
  fluxo_mudou boolean;
  soma_entradas numeric;
BEGIN
  -- auth.uid() nulo é a chave de serviço (funções do servidor, migrations).
  pode_editar_aprovada :=
    auth.uid() IS NULL
    OR public.has_permission(auth.uid(), 'simulacoes.editar_aprovada');

  fluxo_mudou := NEW.dados_completos->'flow' IS DISTINCT FROM OLD.dados_completos->'flow';

  -- Ajuste do fluxo feito por quem aprova, gravado junto com a aprovação.
  aprova_ajustando_fluxo :=
    auth.uid() IS NOT NULL
    AND OLD.status = 'aguardando_aprovacao'
    AND NEW.status = 'aprovada'
    AND NEW.aprovado_por IS NOT DISTINCT FROM auth.uid()
    AND public.pode_aprovar(auth.uid())
    AND NEW.cliente_nome     IS NOT DISTINCT FROM OLD.cliente_nome
    AND NEW.empreendimento   IS NOT DISTINCT FROM OLD.empreendimento
    AND NEW.valor_venda      IS NOT DISTINCT FROM OLD.valor_venda
    AND NEW.pro_soluto_final IS NOT DISTINCT FROM OLD.pro_soluto_final
    AND NEW.user_id          IS NOT DISTINCT FROM OLD.user_id
    AND (COALESCE(NEW.dados_completos, '{}'::jsonb) - 'flow')
        IS NOT DISTINCT FROM (COALESCE(OLD.dados_completos, '{}'::jsonb) - 'flow');

  IF aprova_ajustando_fluxo AND fluxo_mudou THEN
    soma_entradas := COALESCE((
      SELECT SUM((e->>'proSolutoPayment')::numeric)
      FROM jsonb_array_elements(COALESCE(NEW.dados_completos->'flow', '[]'::jsonb)) AS e
    ), 0);
    IF NEW.pro_soluto_final IS NULL OR abs(soma_entradas - NEW.pro_soluto_final) >= 0.01 THEN
      RAISE EXCEPTION 'As entradas do fluxo precisam fechar no pró-soluto total antes da aprovação.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Depois de enviada (aguardando ou aprovada), o conteúdo está travado.
  IF OLD.status IN ('aprovada', 'aguardando_aprovacao')
     AND NOT pode_editar_aprovada
     AND NOT aprova_ajustando_fluxo THEN
    IF NEW.dados_completos  IS DISTINCT FROM OLD.dados_completos
       OR NEW.cliente_nome     IS DISTINCT FROM OLD.cliente_nome
       OR NEW.empreendimento   IS DISTINCT FROM OLD.empreendimento
       OR NEW.valor_venda      IS DISTINCT FROM OLD.valor_venda
       OR NEW.pro_soluto_final IS DISTINCT FROM OLD.pro_soluto_final
       OR NEW.user_id          IS DISTINCT FROM OLD.user_id THEN
      IF OLD.status = 'aprovada' THEN
        RAISE EXCEPTION 'Simulação aprovada não pode ser editada. Duplique a simulação para criar uma nova versão.'
          USING ERRCODE = 'insufficient_privilege';
      ELSE
        RAISE EXCEPTION 'Simulação enviada para aprovação não pode ser editada. Aguarde a decisão de quem aprova.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;

  -- Sem esta trava, voltar a simulação enviada para rascunho destravaria a edição.
  IF OLD.status = 'aguardando_aprovacao' AND NEW.status = 'rascunho' AND NOT pode_editar_aprovada THEN
    RAISE EXCEPTION 'Simulação enviada para aprovação não pode voltar ao rascunho. Aguarde a decisão de quem aprova.'
      USING ERRCODE = 'insufficient_privilege';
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

    IF OLD.status = 'aprovada' AND NEW.status IS DISTINCT FROM 'aprovada' AND NOT pode_editar_aprovada THEN
      RAISE EXCEPTION 'Simulação aprovada não pode voltar ao rascunho por quem a criou. Peça a quem aprova para rejeitá-la, ou duplique a simulação.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
