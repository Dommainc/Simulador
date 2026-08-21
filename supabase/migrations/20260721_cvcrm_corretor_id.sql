-- Vincula cada usuário do simulador ao seu cadastro de corretor no CVCRM.
--
-- Motivo: o corretor só pode consultar pré-cadastros que pertencem a ele. O CVCRM
-- identifica o dono de cada pré-cadastro pelo corretor vinculado; para comparar com
-- quem está logado precisamos guardar esse identificador do lado de cá.
--
-- Optou-se pelo id do CVCRM em vez de casar por nome ou e-mail: nome sofre com
-- abreviações, acentuação e homônimos, e o e-mail do CVCRM pode divergir do e-mail
-- de login do sistema.
--
-- O campo nasce nulo para todos. Enquanto estiver nulo, a edge function opera em
-- modo observação (registra a violação no log, sem bloquear), evitando parar a
-- operação antes de o cadastro estar preenchido.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS cvcrm_corretor_id text;

COMMENT ON COLUMN public.profiles.cvcrm_corretor_id IS
  'Identificador do corretor no CVCRM. Usado para autorizar a consulta de pré-cadastros: o corretor só acessa os que estão vinculados a este id. Nulo = ainda não vinculado.';

-- Um cadastro do CVCRM não deve ser reivindicado por dois usuários do simulador.
CREATE UNIQUE INDEX IF NOT EXISTS profiles_cvcrm_corretor_id_key
  ON public.profiles (cvcrm_corretor_id)
  WHERE cvcrm_corretor_id IS NOT NULL;
