CREATE POLICY "Authenticated users can view evolucao_obra"
ON public.evolucao_obra
FOR SELECT
TO authenticated
USING (true);