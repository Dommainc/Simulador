
-- Create security definer function to check team membership without triggering RLS
CREATE OR REPLACE FUNCTION public.get_team_ids_for_user(_user_id uuid, _role text)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT team_id
  FROM public.team_members
  WHERE user_id = _user_id
    AND role = _role
$$;

-- Create security definer function to get corretor user_ids for a gerente
CREATE OR REPLACE FUNCTION public.get_team_corretor_ids(_gerente_id uuid)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tm_corretor.user_id
  FROM public.team_members tm_gerente
  JOIN public.team_members tm_corretor
    ON tm_gerente.team_id = tm_corretor.team_id
  WHERE tm_gerente.user_id = _gerente_id
    AND tm_gerente.role = 'gerente'
    AND tm_corretor.role = 'corretor'
$$;

-- Drop and recreate team_members policies to avoid recursion
DROP POLICY IF EXISTS "Gerentes visualizam membros do seu time" ON team_members;
CREATE POLICY "Gerentes visualizam membros do seu time"
  ON team_members FOR SELECT TO authenticated
  USING (
    team_id IN (SELECT public.get_team_ids_for_user(auth.uid(), 'gerente'))
  );

-- Drop and recreate teams policy to avoid recursion
DROP POLICY IF EXISTS "Gerentes visualizam seus times" ON teams;
CREATE POLICY "Gerentes visualizam seus times"
  ON teams FOR SELECT TO authenticated
  USING (
    id IN (SELECT public.get_team_ids_for_user(auth.uid(), 'gerente'))
  );

-- Drop and recreate simulacoes policy to avoid recursion
DROP POLICY IF EXISTS "Gerentes veem simulacoes do time" ON simulacoes;
CREATE POLICY "Gerentes veem simulacoes do time"
  ON simulacoes FOR SELECT TO authenticated
  USING (
    user_id IN (SELECT public.get_team_corretor_ids(auth.uid()))
  );
