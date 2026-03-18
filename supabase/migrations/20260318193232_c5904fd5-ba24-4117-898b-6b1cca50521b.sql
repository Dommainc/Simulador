
-- Fix evolucao_obra: remove permissive policy, keep admin-only
DROP POLICY IF EXISTS "Authenticated users can view evolucao_obra" ON public.evolucao_obra;

-- Fix profiles: merge own-profile + admin into single policy
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;

CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'gerente'::app_role));
