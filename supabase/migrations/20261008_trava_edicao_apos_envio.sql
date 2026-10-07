-- Simulação enviada para aprovação não pode mais ser alterada.
--
-- Hoje o banco trava o conteúdo só depois da APROVAÇÃO. Enquanto a simulação
-- aguarda aprovação, o dono ainda conseguia salvar mudanças: o aprovador
-- decidia sobre um conteúdo que podia mudar debaixo dele.
--
-- Agora, enquanto está 'aguardando_aprovacao' (e, como já era, 'aprovada'), o
-- conteúdo — cliente, imóvel, valores, fluxo — só muda para quem tem
-- `simulacoes.editar_aprovada`. Decidir (aprovar/rejeitar) segue como antes: não
-- mexe no conteúdo. 'rejeitada' continua editável, porque é o caminho de volta:
-- o corretor corrige e reenvia.
--
-- Sem a segunda trava, o dono voltaria a simulação para rascunho e a editaria em
-- seguida; por isso voltar de 'aguardando_aprovacao' para 'rascunho' também
-- exige a permissão.
--
-- Nada além disso muda: a permissão e quem a tem são os mesmos, só o texto do
-- catálogo passa a dizer que ela vale também para a simulação enviada.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografias, para conferir no fim que nada mais mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_trava_envio AS
SELECT id, status, aprovado_por, aprovado_em, motivo_rejeicao, dados_completos
FROM public.simulacoes;

CREATE TEMP TABLE _antes_trava_envio_perm AS
SELECT perfil_id, permissao FROM public.perfil_permissoes
WHERE permissao = 'simulacoes.editar_aprovada';

-- ════════════════════════════════════════════════════════════════════════
-- 1. Gatilho: a trava de conteúdo passa a valer também enquanto aguarda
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

  -- Depois de enviada (aguardando ou aprovada), o conteúdo está travado.
  IF OLD.status IN ('aprovada', 'aguardando_aprovacao') AND NOT pode_editar_aprovada THEN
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
-- 2. Texto da permissão: agora vale também para a simulação enviada
-- ════════════════════════════════════════════════════════════════════════
UPDATE public.permissoes SET
  rotulo = 'Editar simulação enviada ou aprovada',
  descricao = 'Alterar os dados de uma simulação depois de enviada para aprovação ou de aprovada. Sem esta permissão, a simulação fica somente leitura nesses estados, inclusive para quem a criou.'
WHERE chave = 'simulacoes.editar_aprovada';

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  mudou INTEGER;
  perm_antes INTEGER;
  perm_depois INTEGER;
BEGIN
  -- Nenhuma simulação foi tocada.
  SELECT count(*) INTO mudou
  FROM _antes_trava_envio a
  FULL JOIN public.simulacoes s ON s.id = a.id
  WHERE a.id IS NULL OR s.id IS NULL
     OR a.status IS DISTINCT FROM s.status
     OR a.aprovado_por IS DISTINCT FROM s.aprovado_por
     OR a.aprovado_em IS DISTINCT FROM s.aprovado_em
     OR a.motivo_rejeicao IS DISTINCT FROM s.motivo_rejeicao
     OR a.dados_completos IS DISTINCT FROM s.dados_completos;
  IF mudou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % simulação(ões) mudaram.', mudou;
  END IF;

  -- Quem tem a permissão é exatamente quem já tinha.
  SELECT count(*) INTO perm_antes FROM _antes_trava_envio_perm;
  SELECT count(*) INTO perm_depois FROM public.perfil_permissoes WHERE permissao = 'simulacoes.editar_aprovada';
  IF perm_antes <> perm_depois OR EXISTS (
    SELECT 1 FROM public.perfil_permissoes p
    WHERE p.permissao = 'simulacoes.editar_aprovada'
      AND NOT EXISTS (SELECT 1 FROM _antes_trava_envio_perm a WHERE a.perfil_id = p.perfil_id)
  ) THEN
    RAISE EXCEPTION 'Migração abortada: a concessão de simulacoes.editar_aprovada mudou.';
  END IF;
END $$;

COMMIT;
