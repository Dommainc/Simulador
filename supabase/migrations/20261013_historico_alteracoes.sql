-- Histórico também registra as alterações feitas depois de salvar a simulação.
--
-- Até aqui o histórico só guardava mudanças de status. Agora cada salvamento que
-- altera o conteúdo (cliente, imóvel, valores, fluxo) gera um evento 'editada',
-- com o autor e a lista dos campos alterados. Continua somente de inclusão, e a
-- visibilidade segue a permissão simulacoes.ver_historico já existente.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia, para conferir no fim que nada em simulacoes mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_historico_alteracoes AS
SELECT id, status, aprovado_por, aprovado_em, motivo_rejeicao, dados_completos, cliente_nome, valor_venda
FROM public.simulacoes;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Novo evento
-- ════════════════════════════════════════════════════════════════════════
ALTER TABLE public.simulacao_historico DROP CONSTRAINT simulacao_historico_evento_check;
ALTER TABLE public.simulacao_historico ADD CONSTRAINT simulacao_historico_evento_check
  CHECK (evento IN ('enviada', 'aprovada', 'rejeitada', 'voltou_a_rascunho', 'editada'));

-- ════════════════════════════════════════════════════════════════════════
-- 2. Gatilho de alteração de conteúdo
-- ════════════════════════════════════════════════════════════════════════
--
-- Dispara só quando o conteúdo muda. Mudança de status não entra aqui: quem
-- registra isso é trg_registra_historico_simulacao. O motivo traz os campos
-- alterados, para o histórico mostrar o que mudou sem guardar a proposta inteira.
CREATE OR REPLACE FUNCTION public.registra_alteracao_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_autor uuid;
  v_nome  text;
  v_campos text[] := ARRAY[]::text[];
BEGIN
  IF NEW.dados_completos IS DISTINCT FROM OLD.dados_completos THEN
    v_campos := array_append(v_campos, 'dados da proposta (clientes, imóvel, valores, fluxo)');
  END IF;
  IF NEW.cliente_nome IS DISTINCT FROM OLD.cliente_nome THEN
    v_campos := array_append(v_campos, 'cliente');
  END IF;
  IF NEW.empreendimento IS DISTINCT FROM OLD.empreendimento THEN
    v_campos := array_append(v_campos, 'empreendimento');
  END IF;
  IF NEW.valor_venda IS DISTINCT FROM OLD.valor_venda THEN
    v_campos := array_append(v_campos, 'valor de venda');
  END IF;
  IF NEW.pro_soluto_final IS DISTINCT FROM OLD.pro_soluto_final THEN
    v_campos := array_append(v_campos, 'pró-soluto');
  END IF;

  IF cardinality(v_campos) = 0 THEN
    RETURN NEW;
  END IF;

  v_autor := auth.uid();
  IF v_autor IS NOT NULL THEN
    SELECT COALESCE(p.full_name, p.email) INTO v_nome FROM public.profiles p WHERE p.user_id = v_autor;
  ELSE
    v_nome := 'Sistema';
  END IF;

  INSERT INTO public.simulacao_historico
    (simulacao_id, evento, usuario_id, usuario_nome, motivo, cliente_nome, empreendimento)
  VALUES
    (NEW.id, 'editada', v_autor, v_nome,
     'Campos alterados: ' || array_to_string(v_campos, ', '),
     NEW.cliente_nome, NEW.empreendimento);

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_registra_alteracao_simulacao
  AFTER UPDATE ON public.simulacoes
  FOR EACH ROW
  WHEN (
    OLD.dados_completos IS DISTINCT FROM NEW.dados_completos
    OR OLD.cliente_nome IS DISTINCT FROM NEW.cliente_nome
    OR OLD.empreendimento IS DISTINCT FROM NEW.empreendimento
    OR OLD.valor_venda IS DISTINCT FROM NEW.valor_venda
    OR OLD.pro_soluto_final IS DISTINCT FROM NEW.pro_soluto_final
  )
  EXECUTE FUNCTION public.registra_alteracao_simulacao();

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência: simulacoes não foi tocada
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  mudou integer;
BEGIN
  SELECT count(*) INTO mudou
  FROM _antes_historico_alteracoes a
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
END $$;

COMMIT;
