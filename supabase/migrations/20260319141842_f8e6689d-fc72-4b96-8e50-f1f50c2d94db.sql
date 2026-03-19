DROP POLICY "Authenticated users can view cca_companies" ON public.cca_companies;
CREATE POLICY "Authenticated users can view cca_companies"
  ON public.cca_companies
  FOR SELECT TO authenticated
  USING (true);