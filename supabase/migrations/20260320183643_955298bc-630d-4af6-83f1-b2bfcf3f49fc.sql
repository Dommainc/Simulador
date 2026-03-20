-- Add missing indexes to prevent full table scans in RLS policies
CREATE INDEX IF NOT EXISTS idx_simulacoes_user_id ON public.simulacoes(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON public.team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team_id ON public.team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_role ON public.team_members(user_id, role);
CREATE INDEX IF NOT EXISTS idx_proposals_created_by ON public.proposals(created_by);
CREATE INDEX IF NOT EXISTS idx_clients_created_by ON public.clients(created_by);
CREATE INDEX IF NOT EXISTS idx_campaigns_proposal_id ON public.campaigns(proposal_id);
CREATE INDEX IF NOT EXISTS idx_proposal_clients_proposal_id ON public.proposal_clients(proposal_id);
CREATE INDEX IF NOT EXISTS idx_proposal_history_proposal_id ON public.proposal_history(proposal_id);