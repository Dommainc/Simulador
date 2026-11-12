-- Teto do limite de parcelas de entrada passa de 100 para 500.
-- Não altera os valores já cadastrados: só amplia o intervalo aceito.

BEGIN;

ALTER TABLE public.empreendimentos
  DROP CONSTRAINT IF EXISTS empreendimentos_max_parcelas_entrada_check;

ALTER TABLE public.empreendimentos
  ADD CONSTRAINT empreendimentos_max_parcelas_entrada_check
  CHECK (max_parcelas_entrada IS NULL OR max_parcelas_entrada BETWEEN 1 AND 500);

COMMENT ON COLUMN public.empreendimentos.max_parcelas_entrada IS
  'Máximo de parcelas de entrada (pró-soluto) que uma simulação deste empreendimento pode ter, de 1 a 500. Nulo = 100.';

COMMIT;
