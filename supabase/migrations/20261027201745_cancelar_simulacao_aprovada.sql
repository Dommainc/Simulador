-- Cancelamento administrativo de simulações aprovadas.
-- Só prepara as regras e o catálogo. Nenhuma simulação existente é cancelada.
BEGIN;

INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('simulacoes.cancelar_aprovada', 'Simulações', 'Cancelar simulação aprovada',
   'Cancelar uma simulação aprovada, com motivo, responsável e data no histórico. Exige também Gerenciar todas as simulações.', 39)
ON CONFLICT (chave) DO UPDATE SET rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'simulacoes.cancelar_aprovada' FROM public.perfis_acesso
WHERE nome = 'Administrador'
ON CONFLICT DO NOTHING;

ALTER TABLE public.simulacoes
  ADD COLUMN IF NOT EXISTS cancelado_por uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS cancelado_em timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text;

ALTER TABLE public.simulacoes DROP CONSTRAINT IF EXISTS simulacoes_status_check;
ALTER TABLE public.simulacoes ADD CONSTRAINT simulacoes_status_check
  CHECK (status IN ('rascunho', 'aguardando_aprovacao', 'aprovada', 'rejeitada', 'cancelada'));

-- Não substitui as regras de aprovação/edição já existentes. A nova proteção
-- roda primeiro e vale mesmo para PATCH direto pela API, fora da interface.
CREATE OR REPLACE FUNCTION public.checa_cancelamento_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'cancelada' OR NEW.cancelado_por IS NOT NULL
       OR NEW.cancelado_em IS NOT NULL OR NEW.motivo_cancelamento IS NOT NULL THEN
      RAISE EXCEPTION 'Só é possível cancelar uma simulação que já foi aprovada.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- Cancelamento definitivo: não pode reabrir nem alterar os dados históricos.
  IF OLD.status = 'cancelada' THEN
    IF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
      RAISE EXCEPTION 'Simulação cancelada é somente leitura e não pode ser reaberta.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelada' THEN
    IF OLD.status IS DISTINCT FROM 'aprovada' THEN
      RAISE EXCEPTION 'Só é possível cancelar uma simulação aprovada.' USING ERRCODE = '42501';
    END IF;
    IF auth.uid() IS NULL
       OR NOT public.has_permission(auth.uid(), 'simulacoes.cancelar_aprovada')
       OR NOT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas') THEN
      RAISE EXCEPTION 'Apenas um administrador com permissão pode cancelar uma simulação aprovada.' USING ERRCODE = '42501';
    END IF;
    IF NEW.motivo_cancelamento IS NULL OR length(btrim(NEW.motivo_cancelamento)) NOT BETWEEN 1 AND 500 THEN
      RAISE EXCEPTION 'Informe um motivo de cancelamento com até 500 caracteres.' USING ERRCODE = '22023';
    END IF;
    -- A aprovação original e todo o conteúdo ficam intactos. Só os dados de
    -- cancelamento podem mudar nesta operação; autor/data são definidos no servidor.
    IF (to_jsonb(NEW) - ARRAY['status','cancelado_por','cancelado_em','motivo_cancelamento','updated_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','cancelado_por','cancelado_em','motivo_cancelamento','updated_at']) THEN
      RAISE EXCEPTION 'O cancelamento não pode alterar o conteúdo nem a aprovação original.' USING ERRCODE = '42501';
    END IF;
    NEW.cancelado_por := auth.uid();
    NEW.cancelado_em := now();
    NEW.motivo_cancelamento := btrim(NEW.motivo_cancelamento);
    RETURN NEW;
  END IF;

  IF NEW.cancelado_por IS DISTINCT FROM OLD.cancelado_por
     OR NEW.cancelado_em IS DISTINCT FROM OLD.cancelado_em
     OR NEW.motivo_cancelamento IS DISTINCT FROM OLD.motivo_cancelamento THEN
    RAISE EXCEPTION 'Os dados de cancelamento só podem ser registrados ao cancelar uma simulação aprovada.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.checa_cancelamento_simulacao() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_00_checa_cancelamento_simulacao ON public.simulacoes;
CREATE TRIGGER trg_00_checa_cancelamento_simulacao
  BEFORE INSERT OR UPDATE ON public.simulacoes
  FOR EACH ROW EXECUTE FUNCTION public.checa_cancelamento_simulacao();

ALTER TABLE public.simulacao_historico DROP CONSTRAINT IF EXISTS simulacao_historico_evento_check;
ALTER TABLE public.simulacao_historico ADD CONSTRAINT simulacao_historico_evento_check
  CHECK (evento IN ('enviada','aprovada','rejeitada','voltou_a_rascunho','editada','cancelada'));

-- O gatilho atual de histórico não trata cancelada. Este adiciona o evento sem
-- mudar nem duplicar os registros de aprovação e rejeição existentes.
CREATE OR REPLACE FUNCTION public.registra_cancelamento_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome text;
BEGIN
  SELECT COALESCE(p.full_name, p.email) INTO v_nome
  FROM public.profiles p WHERE p.user_id = NEW.cancelado_por;
  INSERT INTO public.simulacao_historico
    (simulacao_id, evento, usuario_id, usuario_nome, motivo, cliente_nome, empreendimento)
  VALUES
    (NEW.id, 'cancelada', NEW.cancelado_por, v_nome, NEW.motivo_cancelamento, NEW.cliente_nome, NEW.empreendimento);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.registra_cancelamento_simulacao() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_registra_cancelamento_simulacao ON public.simulacoes;
CREATE TRIGGER trg_registra_cancelamento_simulacao
  AFTER UPDATE ON public.simulacoes
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelada')
  EXECUTE FUNCTION public.registra_cancelamento_simulacao();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.perfil_permissoes pp
    JOIN public.perfis_acesso p ON p.id = pp.perfil_id
    WHERE p.nome = 'Administrador' AND pp.permissao = 'simulacoes.cancelar_aprovada'
  ) THEN
    RAISE EXCEPTION 'Perfil Administrador não encontrado. Nenhuma alteração aplicada.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.perfil_permissoes pp
    JOIN public.perfis_acesso p ON p.id = pp.perfil_id
    WHERE pp.permissao = 'simulacoes.cancelar_aprovada' AND p.nome <> 'Administrador'
  ) THEN
    RAISE EXCEPTION 'Permissão de cancelamento encontrada em perfil não administrativo.';
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
