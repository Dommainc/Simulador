-- Trava de envio sem pré-cadastro vale só para simulações criadas a partir desta regra.
--
-- As simulações já existentes (criadas até o corte abaixo) continuam podendo ser
-- enviadas como antes, mesmo sem precadastro_id. A regra passa a valer para as
-- criadas depois do corte: essas precisam do ID para entrar em 'aguardando_aprovacao'.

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
     AND NULLIF(btrim(COALESCE(NEW.dados_completos ->> 'precadastro_id', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o ID do pré-cadastro (CV CRM) antes de enviar a simulação para aprovação.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
