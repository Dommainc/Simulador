-- Fluxo de Aprovação de Simulações

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_aprovador BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.simulacoes
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'aguardando_aprovacao', 'aprovada', 'rejeitada')),
  ADD COLUMN IF NOT EXISTS aprovado_por UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS aprovado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS motivo_rejeicao TEXT;

-- Recria políticas unificadas
DROP POLICY IF EXISTS "Admins can view all simulacoes" ON public.simulacoes;
DROP POLICY IF EXISTS "Users can view own simulacoes" ON public.simulacoes;
DROP POLICY IF EXISTS "Users can update own simulacoes" ON public.simulacoes;
DROP POLICY IF EXISTS "Users can delete own simulacoes" ON public.simulacoes;

CREATE POLICY "simulacoes_select" ON public.simulacoes
  FOR SELECT USING (
    auth.uid() = user_id
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'gerente')
    OR EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_aprovador = TRUE)
  );

-- Nota: aprovador tem acesso de leitura a TODAS as simulações (não filtrado por status no RLS).
-- A tela Aprovacoes.tsx filtra por status = 'aguardando_aprovacao' na query. Acesso amplo é intencional.

CREATE POLICY "simulacoes_update" ON public.simulacoes
  FOR UPDATE USING (
    auth.uid() = user_id
    OR has_role(auth.uid(), 'admin')
    OR has_role(auth.uid(), 'gerente')
    OR EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_aprovador = TRUE)
  );

CREATE POLICY "simulacoes_delete" ON public.simulacoes
  FOR DELETE USING (
    (auth.uid() = user_id AND status = 'rascunho')
    OR has_role(auth.uid(), 'admin')
  );
