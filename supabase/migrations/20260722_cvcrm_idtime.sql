-- Guarda o time do corretor no CVCRM, alimentado pela sincronização.
--
-- Motivo: a regra de acesso ao pré-cadastro dá ao gerente visibilidade sobre os
-- pré-cadastros do seu time. O CVCRM entrega o time dentro do próprio registro do
-- corretor (campos idtime/time), então basta espelhar aqui — não é preciso
-- enumerar times, o que seria inviável: a rota de listagem devolve 405.
--
-- Guardamos também o nome do time para exibição, evitando uma segunda consulta só
-- para mostrar "Time Viabilizador ( Duque de Caxias RJ )" na tela.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS cvcrm_idtime text,
  ADD COLUMN IF NOT EXISTS cvcrm_time_nome text,
  ADD COLUMN IF NOT EXISTS cvcrm_sincronizado_em timestamptz;

COMMENT ON COLUMN public.profiles.cvcrm_idtime IS
  'Id do time do corretor no CVCRM. Usado para dar ao gerente acesso aos pré-cadastros do seu time.';
COMMENT ON COLUMN public.profiles.cvcrm_time_nome IS
  'Nome do time no CVCRM, espelhado para exibição.';
COMMENT ON COLUMN public.profiles.cvcrm_sincronizado_em IS
  'Quando este vínculo foi atualizado pela última sincronização com o CVCRM.';

-- Consultado a cada verificação de acesso de gerente.
CREATE INDEX IF NOT EXISTS profiles_cvcrm_idtime_idx
  ON public.profiles (cvcrm_idtime)
  WHERE cvcrm_idtime IS NOT NULL;
