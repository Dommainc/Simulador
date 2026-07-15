ALTER TABLE public.unidade_valores
  ADD COLUMN IF NOT EXISTS valor_avaliacao NUMERIC(14,2);
