-- Venda Futura pode ser enviada para aprovação sem pré-cadastro (CV CRM) vinculado.
--
-- Mantém a regra de 20261202_trava_envio_precadastro_so_novas: vale só para simulações
-- criadas depois do corte, e só na transição para 'aguardando_aprovacao'. A única
-- diferença é a exceção para tipo_venda = 'futura'.
--
-- NÃO aplicada ainda: aplicar só com o OK do responsável pelo banco.

BEGIN;

CREATE OR REPLACE FUNCTION public.checa_precadastro_no_envio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.created_at >= TIMESTAMPTZ '2026-12-02 23:59:59+00'
     AND NEW.status = 'aguardando_aprovacao'
     AND OLD.status IS DISTINCT FROM 'aguardando_aprovacao'
     AND COALESCE(NEW.dados_completos #>> '{simulation_params,tipo_venda}', '') <> 'futura'
     AND NULLIF(btrim(COALESCE(NEW.dados_completos ->> 'precadastro_id', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o ID do pré-cadastro (CV CRM) antes de enviar a simulação para aprovação.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
