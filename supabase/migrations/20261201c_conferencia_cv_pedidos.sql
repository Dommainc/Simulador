-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita.
-- Pedidos de conferência de documentos feitos pela simulação (botão "Conferir documentos").
-- O Simulador grava o pedido; o agente (agente-conferencia-cv, comando `fila`) o executa em
-- teste seco e grava o resultado em conferencias_cv. Desenho:
-- docs/superpowers/specs/2026-12-01-conferencia-documentos-simulacao-design.md
BEGIN;

-- 1. Permissão nova: disparar a conferência (ver resultados continua em conferencia_cv.ver).
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('conferencia_cv.executar', 'Cadastros', 'Conferir documentos do pré-cadastro',
   'Pedir, a partir da simulação, a conferência automática dos documentos do pré-cadastro vinculado. Cada pedido usa créditos da IA.', 64)
ON CONFLICT (chave) DO UPDATE SET rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'conferencia_cv.executar' FROM public.perfis_acesso
WHERE nome IN ('Administrador', 'Administrador e aprovador', 'Backoffice')
ON CONFLICT DO NOTHING;

-- 2. Fila de pedidos. Uma linha por pedido; o agente a atualiza com a service role (ignora RLS).
CREATE TABLE IF NOT EXISTS public.conferencias_cv_pedidos (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idprecadastro  INTEGER NOT NULL CHECK (idprecadastro > 0),
  status         TEXT NOT NULL DEFAULT 'pendente'
                 CHECK (status IN ('pendente', 'executando', 'concluido', 'erro')),
  solicitado_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  -- Frase curta e fixa, sem dado de cliente.
  mensagem_erro  TEXT,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  iniciado_em    TIMESTAMPTZ,
  concluido_em   TIMESTAMPTZ
);

-- No máximo um pedido ativo por pré-cadastro: evita cliques e agentes duplicados.
CREATE UNIQUE INDEX IF NOT EXISTS conferencias_cv_pedidos_um_ativo
  ON public.conferencias_cv_pedidos (idprecadastro) WHERE status IN ('pendente', 'executando');
CREATE INDEX IF NOT EXISTS conferencias_cv_pedidos_fila
  ON public.conferencias_cv_pedidos (criado_em) WHERE status = 'pendente';
CREATE INDEX IF NOT EXISTS conferencias_cv_pedidos_por_precadastro
  ON public.conferencias_cv_pedidos (idprecadastro, criado_em DESC);

ALTER TABLE public.conferencias_cv_pedidos ENABLE ROW LEVEL SECURITY;

-- Leitura: quem vê as conferências lê todos os pedidos; quem só executa lê os próprios.
DROP POLICY IF EXISTS "conferencia_pedidos_ver" ON public.conferencias_cv_pedidos;
CREATE POLICY "conferencia_pedidos_ver" ON public.conferencias_cv_pedidos
  FOR SELECT TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'conferencia_cv.ver'::text)));

DROP POLICY IF EXISTS "conferencia_pedidos_proprios" ON public.conferencias_cv_pedidos;
CREATE POLICY "conferencia_pedidos_proprios" ON public.conferencias_cv_pedidos
  FOR SELECT TO authenticated
  USING (solicitado_por = (SELECT auth.uid())
         AND (SELECT has_permission(auth.uid(), 'conferencia_cv.executar'::text)));

-- Criação: só com a permissão, em nome de si mesmo e sempre como pendente.
-- Não há policy de UPDATE nem DELETE para usuários: o andamento é do agente.
DROP POLICY IF EXISTS "conferencia_pedidos_criar" ON public.conferencias_cv_pedidos;
CREATE POLICY "conferencia_pedidos_criar" ON public.conferencias_cv_pedidos
  FOR INSERT TO authenticated
  WITH CHECK (solicitado_por = (SELECT auth.uid())
              AND status = 'pendente'
              AND (SELECT has_permission(auth.uid(), 'conferencia_cv.executar'::text)));

NOTIFY pgrst, 'reload schema';
COMMIT;
