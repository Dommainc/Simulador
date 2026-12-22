-- Proteção dos campos cv_* do andamento no CV (pacote 3).
--
-- Fica separada da 20261218b porque os gatilhos rodam em todo salvamento de simulação,
-- inclusive no sistema em produção. Aplicar só junto com a publicação do pacote 3, depois
-- de testar o salvamento e a duplicação de simulações com ela aplicada.

BEGIN;

-- Os campos cv_* só mudam pela função no servidor (service_role). Quem edita a própria
-- simulação continua podendo editar o resto, mas não forja a etapa nem a data da venda.
CREATE OR REPLACE FUNCTION public.proteger_andamento_cv()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.cv_etapa := OLD.cv_etapa;
    NEW.cv_etapa_em := OLD.cv_etapa_em;
    NEW.cv_idreserva := OLD.cv_idreserva;
    NEW.cv_vendido_em := OLD.cv_vendido_em;
    NEW.cv_consultado_em := OLD.cv_consultado_em;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS simulacoes_proteger_andamento_cv ON public.simulacoes;
CREATE TRIGGER simulacoes_proteger_andamento_cv
  BEFORE UPDATE ON public.simulacoes
  FOR EACH ROW EXECUTE FUNCTION public.proteger_andamento_cv();

-- Também no INSERT: uma simulação nova (ou duplicada) não traz etapa copiada.
CREATE OR REPLACE FUNCTION public.limpar_andamento_cv_novo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.cv_etapa := NULL;
    NEW.cv_etapa_em := NULL;
    NEW.cv_idreserva := NULL;
    NEW.cv_vendido_em := NULL;
    NEW.cv_consultado_em := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS simulacoes_limpar_andamento_cv ON public.simulacoes;
CREATE TRIGGER simulacoes_limpar_andamento_cv
  BEFORE INSERT ON public.simulacoes
  FOR EACH ROW EXECUTE FUNCTION public.limpar_andamento_cv_novo();

COMMIT;
