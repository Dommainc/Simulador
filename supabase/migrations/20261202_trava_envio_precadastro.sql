-- Só simulação com pré-cadastro (CV CRM) vinculado pode ser enviada para aprovação.
--
-- A tela já bloqueia o botão "Enviar para Aprovação" sem o ID. Esta trava fecha o
-- mesmo caminho no banco: uma transição que leve a simulação a 'aguardando_aprovacao'
-- falha se `dados_completos->>'precadastro_id'` estiver vazio.
--
-- A simulação pode continuar sendo salva sem o ID; só o envio é bloqueado.
-- Trigger separado (não altera checa_transicao_status_simulacao).

BEGIN;

CREATE OR REPLACE FUNCTION public.checa_precadastro_no_envio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'aguardando_aprovacao'
     AND OLD.status IS DISTINCT FROM 'aguardando_aprovacao'
     AND NULLIF(btrim(COALESCE(NEW.dados_completos ->> 'precadastro_id', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o ID do pré-cadastro (CV CRM) antes de enviar a simulação para aprovação.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trava_envio_precadastro ON public.simulacoes;

CREATE TRIGGER trava_envio_precadastro
  BEFORE UPDATE ON public.simulacoes
  FOR EACH ROW
  EXECUTE FUNCTION public.checa_precadastro_no_envio();

COMMIT;
