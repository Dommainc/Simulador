-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita.
-- Interruptor para ligar e desligar (pausar e retomar) a conferência automática de documentos.
-- O agente consulta `ativo` a cada ciclo da fila: desligado, não pega pedidos e não gasta créditos.
-- Com `ativo = false` o banco também recusa novos pedidos. Desenho:
-- docs/superpowers/specs/2026-12-01-conferencia-documentos-simulacao-design.md
BEGIN;

-- 1. Permissão nova: só Administrador liga e desliga.
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('conferencia_cv.configurar', 'Cadastros', 'Ligar e desligar a conferência automática',
   'Pausar e retomar a conferência automática dos documentos do pré-cadastro. Desligada, nenhum pedido novo é aceito nem executado.', 66)
ON CONFLICT (chave) DO UPDATE SET rotulo = EXCLUDED.rotulo, descricao = EXCLUDED.descricao;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'conferencia_cv.configurar' FROM public.perfis_acesso
WHERE nome = 'Administrador'
ON CONFLICT DO NOTHING;

-- 2. Configuração: uma única linha (a chave booleana com CHECK impede uma segunda).
CREATE TABLE IF NOT EXISTS public.conferencia_cv_config (
  id             BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  ativo          BOOLEAN NOT NULL DEFAULT TRUE,
  atualizado_por UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  atualizado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.conferencia_cv_config (id, ativo) VALUES (TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

-- Quem e quando: preenchido pelo banco, o cliente não escolhe.
CREATE OR REPLACE FUNCTION public.conferencia_cv_config_carimbo() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.atualizado_em := now();
  NEW.atualizado_por := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS conferencia_cv_config_carimbo ON public.conferencia_cv_config;
CREATE TRIGGER conferencia_cv_config_carimbo
  BEFORE UPDATE ON public.conferencia_cv_config
  FOR EACH ROW EXECUTE FUNCTION public.conferencia_cv_config_carimbo();

ALTER TABLE public.conferencia_cv_config ENABLE ROW LEVEL SECURITY;

-- Leitura: quem vê, executa ou configura a conferência precisa saber se ela está ligada.
DROP POLICY IF EXISTS "conferencia_config_ler" ON public.conferencia_cv_config;
CREATE POLICY "conferencia_config_ler" ON public.conferencia_cv_config
  FOR SELECT TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'conferencia_cv.ver'::text))
        OR (SELECT has_permission(auth.uid(), 'conferencia_cv.executar'::text))
        OR (SELECT has_permission(auth.uid(), 'conferencia_cv.configurar'::text)));

-- Alteração: só quem configura. Não há policy de INSERT nem DELETE: a linha é única e fixa.
DROP POLICY IF EXISTS "conferencia_config_alterar" ON public.conferencia_cv_config;
CREATE POLICY "conferencia_config_alterar" ON public.conferencia_cv_config
  FOR UPDATE TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'conferencia_cv.configurar'::text)))
  WITH CHECK ((SELECT has_permission(auth.uid(), 'conferencia_cv.configurar'::text)));

-- 3. Desligada, o banco recusa pedido novo. Sem linha de configuração, também recusa.
DROP POLICY IF EXISTS "conferencia_pedidos_criar" ON public.conferencias_cv_pedidos;
CREATE POLICY "conferencia_pedidos_criar" ON public.conferencias_cv_pedidos
  FOR INSERT TO authenticated
  WITH CHECK (solicitado_por = (SELECT auth.uid())
              AND status = 'pendente'
              AND (SELECT has_permission(auth.uid(), 'conferencia_cv.executar'::text))
              AND COALESCE((SELECT ativo FROM public.conferencia_cv_config WHERE id), FALSE));

NOTIFY pgrst, 'reload schema';
COMMIT;
