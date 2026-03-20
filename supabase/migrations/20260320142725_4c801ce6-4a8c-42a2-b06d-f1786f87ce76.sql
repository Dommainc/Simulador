
-- Tabela de times
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Tabela de membros do time
CREATE TABLE team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('gerente', 'corretor')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(team_id, user_id)
);

-- RLS: teams
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins gerenciam times"
  ON teams FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Gerentes visualizam seus times"
  ON teams FOR SELECT TO authenticated
  USING (
    id IN (
      SELECT team_id FROM team_members
      WHERE user_id = auth.uid() AND role = 'gerente'
    )
  );

-- RLS: team_members
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins gerenciam membros"
  ON team_members FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Gerentes visualizam membros do seu time"
  ON team_members FOR SELECT TO authenticated
  USING (
    team_id IN (
      SELECT team_id FROM team_members
      WHERE user_id = auth.uid() AND role = 'gerente'
    )
  );

-- RLS: simulacoes — adicionar policy para gerentes verem simulações do seu time
CREATE POLICY "Gerentes veem simulacoes do time"
  ON simulacoes FOR SELECT TO authenticated
  USING (
    user_id IN (
      SELECT tm_corretor.user_id
      FROM team_members tm_gerente
      JOIN team_members tm_corretor
        ON tm_gerente.team_id = tm_corretor.team_id
      WHERE tm_gerente.user_id = auth.uid()
        AND tm_gerente.role = 'gerente'
        AND tm_corretor.role = 'corretor'
    )
  );
