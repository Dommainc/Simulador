-- Limite de parcelas de entrada (pró-soluto) por empreendimento.
--
-- Nulo = sem valor configurado: o sistema usa 100, que é também o teto aceito.
-- Não apaga parcelas já lançadas: um limite reduzido só impede novas parcelas.

BEGIN;

ALTER TABLE public.empreendimentos
  ADD COLUMN IF NOT EXISTS max_parcelas_entrada INTEGER
  CHECK (max_parcelas_entrada IS NULL OR max_parcelas_entrada BETWEEN 1 AND 100);

COMMENT ON COLUMN public.empreendimentos.max_parcelas_entrada IS
  'Máximo de parcelas de entrada (pró-soluto) que uma simulação deste empreendimento pode ter. Nulo = 100.';

COMMIT;
