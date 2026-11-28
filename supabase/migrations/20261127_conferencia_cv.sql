-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita.
-- Aba "Conferência CV" no painel administrativo: resultados do agente de
-- conferência de documentos do pré-cadastro (repositório agente-conferencia-cv).
-- O agente grava com a service role (ignora RLS); usuários só leem, por permissão.
BEGIN;

-- 1. Permissão nova no catálogo.
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('conferencia_cv.ver', 'Cadastros', 'Ver conferência de documentos',
   'Ver, no painel administrativo, o resultado da conferência automática dos documentos do pré-cadastro no CV.', 63)
ON CONFLICT (chave) DO UPDATE SET rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao;

-- 2. Perfil Backoffice (novo) e atribuição da permissão a Administrador,
--    Administrador e aprovador e Backoffice.
INSERT INTO public.perfis_acesso (nome, descricao, do_sistema) VALUES
  ('Backoffice', 'Confere documentos do pré-cadastro e acompanha a conferência automática.', FALSE)
ON CONFLICT (nome) DO NOTHING;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'conferencia_cv.ver' FROM public.perfis_acesso
WHERE nome IN ('Administrador', 'Administrador e aprovador', 'Backoffice')
ON CONFLICT DO NOTHING;

-- 3. Tabela de resultados. Uma linha por execução de conferência de um pré-cadastro.
CREATE TABLE IF NOT EXISTS public.conferencias_cv (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idprecadastro   INTEGER NOT NULL,
  cliente_nome    TEXT,
  situacao        TEXT,
  veredito        TEXT NOT NULL CHECK (veredito IN ('DIVERGENCIA', 'INCOMPLETO', 'REVISAR', 'OK')),
  contagem        JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Por documento: arquivo, tipo, categoria e lista de achados (campo, status, detalhe).
  -- Sem CPF completo nem documento anexado.
  documentos      JSONB NOT NULL DEFAULT '[]'::jsonb,
  link            TEXT,
  gerado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  criado_em       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conferencias_cv_por_precadastro ON public.conferencias_cv (idprecadastro, gerado_em DESC);
CREATE INDEX IF NOT EXISTS conferencias_cv_por_veredito    ON public.conferencias_cv (veredito, gerado_em DESC);

ALTER TABLE public.conferencias_cv ENABLE ROW LEVEL SECURITY;

-- Leitura: só quem tem a permissão. Não há policy de escrita para usuários;
-- o agente grava com a service role.
DROP POLICY IF EXISTS "conferencia_cv_ver" ON public.conferencias_cv;
CREATE POLICY "conferencia_cv_ver" ON public.conferencias_cv
  FOR SELECT TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'conferencia_cv.ver'::text)));

NOTIFY pgrst, 'reload schema';
COMMIT;
