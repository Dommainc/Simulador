-- Perfis de acesso montados pelo administrador — ETAPA 1 (fundação).
--
-- Cria a estrutura, o catálogo de permissões, os perfis iniciais e migra os 376
-- usuários. NADA passa a decidir por permissão ainda: as policies continuam
-- perguntando has_role(). Esta etapa é deliberadamente um no-op de comportamento,
-- para que a atribuição de cada pessoa possa ser conferida antes de a barreira
-- mudar de lugar.
--
-- Desenho em docs/superpowers/specs/2026-09-09-perfis-de-acesso-design.md

-- ════════════════════════════════════════════════════════════════════════
-- Catálogo de permissões — fixo, versionado com o código
-- ════════════════════════════════════════════════════════════════════════
--
-- Não é editável pelo administrador, e isso é a decisão central do desenho: uma
-- permissão só significa algo porque existe código que a verifica. Permitir
-- inventar chaves na tela produziria botões desligados de tudo.
CREATE TABLE IF NOT EXISTS public.permissoes (
  chave      TEXT PRIMARY KEY,
  grupo      TEXT NOT NULL,
  rotulo     TEXT NOT NULL,
  descricao  TEXT NOT NULL,
  ordem      INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.permissoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados leem o catalogo de permissoes" ON public.permissoes;
CREATE POLICY "Autenticados leem o catalogo de permissoes" ON public.permissoes
  FOR SELECT TO authenticated USING (true);

-- Sem policy de escrita: o catálogo muda por migration, junto com o código que
-- passa a enforçar a permissão nova.

INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('simulacoes.criar_livre', 'Simulações', 'Iniciar simulação livremente',
   'Começar uma simulação sem precisar selecionar a unidade no mapa de disponibilidade.', 10),
  ('simulacoes.ver_do_time', 'Simulações', 'Ver simulações do time',
   'Enxergar as simulações dos corretores do mesmo time no CVCRM.', 20),
  ('simulacoes.ver_todas', 'Simulações', 'Ver todas as simulações',
   'Enxergar as simulações de qualquer pessoa, incluindo os dados pessoais dos clientes.', 30),
  ('simulacoes.aprovar', 'Simulações', 'Aprovar e rejeitar',
   'Abrir a tela de Aprovações e decidir sobre as simulações enviadas.', 40),
  ('simulacoes.excluir_de_terceiros', 'Simulações', 'Excluir simulação de terceiros',
   'Excluir simulações criadas por outras pessoas. Cada um sempre pode excluir os próprios rascunhos.', 50),

  ('mapa.ver', 'Mapa', 'Ver o mapa de disponibilidade',
   'Consultar unidades, status e valores no mapa.', 60),
  ('mapa.editar_valores', 'Mapa', 'Editar valores de unidade',
   'Alterar valor de venda, avaliação, área e demais dados das unidades.', 70),

  ('empreendimentos.gerenciar', 'Cadastros', 'Gerenciar empreendimentos',
   'Cadastrar empreendimentos e manter a curva de evolução de obra, que alimenta a taxa de obra.', 80),
  ('cca.gerenciar', 'Cadastros', 'Gerenciar CCA',
   'Cadastrar e editar as empresas correspondentes.', 90),
  ('times.ver', 'Cadastros', 'Ver times',
   'Abrir as telas de Times e Meu Time.', 100),

  ('usuarios.gerenciar', 'Administração', 'Gerenciar usuários',
   'Criar contas, bloquear, redefinir senha e atribuir perfis de acesso.', 110),
  ('perfis.gerenciar', 'Administração', 'Gerenciar perfis de acesso',
   'Criar e editar os perfis e o que cada um permite.', 120),
  ('sincronizacao.executar', 'Administração', 'Executar sincronização',
   'Disparar a sincronização com o CVCRM e decidir sobre os bloqueios sugeridos.', 130)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo,
      rotulo = EXCLUDED.rotulo,
      descricao = EXCLUDED.descricao,
      ordem = EXCLUDED.ordem;

-- ════════════════════════════════════════════════════════════════════════
-- Perfis e o que cada um concede
-- ════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.perfis_acesso (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        TEXT NOT NULL UNIQUE,
  descricao   TEXT,
  -- Perfis semeados aqui. Podem ser editados, mas não excluídos enquanto
  -- tiverem usuários — evita deixar alguém sem perfil nenhum.
  do_sistema  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.perfil_permissoes (
  perfil_id  UUID NOT NULL REFERENCES public.perfis_acesso(id) ON DELETE CASCADE,
  permissao  TEXT NOT NULL REFERENCES public.permissoes(chave) ON DELETE CASCADE,
  PRIMARY KEY (perfil_id, permissao)
);

-- Um perfil por usuário: hoje ninguém acumula papéis (verificado em produção),
-- e somar perfis criaria a pergunta "o que vence quando um concede e outro
-- nega", que não precisa existir.
CREATE TABLE IF NOT EXISTS public.usuario_perfil (
  user_id       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  perfil_id     UUID NOT NULL REFERENCES public.perfis_acesso(id),
  atribuido_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  atribuido_por UUID REFERENCES auth.users(id)
);

CREATE INDEX IF NOT EXISTS usuario_perfil_por_perfil ON public.usuario_perfil (perfil_id);

ALTER TABLE public.perfis_acesso     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.perfil_permissoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuario_perfil    ENABLE ROW LEVEL SECURITY;

-- Nesta etapa quem administra ainda é definido por has_role. A troca para
-- has_permission('perfis.gerenciar') acontece na etapa 2, junto com as demais.
DROP POLICY IF EXISTS "Admins gerenciam perfis" ON public.perfis_acesso;
CREATE POLICY "Admins gerenciam perfis" ON public.perfis_acesso
  FOR ALL USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Autenticados leem perfis" ON public.perfis_acesso;
CREATE POLICY "Autenticados leem perfis" ON public.perfis_acesso
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins gerenciam permissoes do perfil" ON public.perfil_permissoes;
CREATE POLICY "Admins gerenciam permissoes do perfil" ON public.perfil_permissoes
  FOR ALL USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- Leitura aberta a autenticados: a tela precisa saber o que o próprio usuário
-- pode fazer para esconder o que ele não pode. Isso não concede nada — quem
-- concede é a RLS de cada tabela.
DROP POLICY IF EXISTS "Autenticados leem permissoes do perfil" ON public.perfil_permissoes;
CREATE POLICY "Autenticados leem permissoes do perfil" ON public.perfil_permissoes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins atribuem perfil" ON public.usuario_perfil;
CREATE POLICY "Admins atribuem perfil" ON public.usuario_perfil
  FOR ALL USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Cada um le o proprio perfil" ON public.usuario_perfil;
CREATE POLICY "Cada um le o proprio perfil" ON public.usuario_perfil
  FOR SELECT USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'gerente'));

-- ════════════════════════════════════════════════════════════════════════
-- has_permission
-- ════════════════════════════════════════════════════════════════════════
--
-- SECURITY DEFINER pelo mesmo motivo de has_role: será chamada de dentro de
-- policies, e ler as tabelas com as permissões do próprio usuário reintroduziria
-- a recursão de RLS corrigida em 20260320144129.
CREATE OR REPLACE FUNCTION public.has_permission(_user_id UUID, _permissao TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.usuario_perfil up
    JOIN public.perfil_permissoes pp ON pp.perfil_id = up.perfil_id
    WHERE up.user_id = _user_id
      AND pp.permissao = _permissao
  );
$$;

COMMENT ON FUNCTION public.has_permission(UUID, TEXT) IS
  'Verdadeiro quando o perfil do usuário concede a permissão. Substitui has_role '
  'nas policies a partir da etapa 2.';

-- ════════════════════════════════════════════════════════════════════════
-- Perfis iniciais, espelhando exatamente a base atual
-- ════════════════════════════════════════════════════════════════════════
--
-- As combinações foram levantadas em produção: 364 corretores, 7 gerentes, 3
-- admins sem is_aprovador e 2 com. Os dois perfis de administrador existem
-- porque a diferença é real — a tela de Aprovações é liberada só por
-- is_aprovador. Fundi-los tiraria acesso de duas pessoas ou daria a três.
INSERT INTO public.perfis_acesso (nome, descricao, do_sistema) VALUES
  ('Corretor', 'Monta simulações a partir do mapa e acompanha as próprias.', TRUE),
  ('Gerente', 'Acompanha o time e inicia simulações livremente.', TRUE),
  ('Administrador', 'Acesso completo à administração do sistema.', TRUE),
  ('Administrador e aprovador', 'Administração completa, incluindo aprovar simulações.', TRUE)
ON CONFLICT (nome) DO NOTHING;

-- Corretor: só o mapa. Ver e criar as PRÓPRIAS simulações é piso de todo
-- usuário, não permissão — por isso não aparece aqui.
INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT p.id, k.chave
FROM public.perfis_acesso p
CROSS JOIN (VALUES ('mapa.ver')) AS k(chave)
WHERE p.nome = 'Corretor'
ON CONFLICT DO NOTHING;

-- Gerente: inclui mapa.editar_valores porque a policy unidade_valores_write já
-- libera gerente hoje. A tela só oferece o botão para admin — divergência
-- preexistente entre RLS e interface. Na migração vale a RLS, que é a barreira
-- real; alinhar as duas é assunto da etapa 2.
INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT p.id, k.chave
FROM public.perfis_acesso p
CROSS JOIN (VALUES
  ('mapa.ver'), ('mapa.editar_valores'),
  ('simulacoes.criar_livre'), ('simulacoes.ver_do_time'),
  ('times.ver')
) AS k(chave)
WHERE p.nome = 'Gerente'
ON CONFLICT DO NOTHING;

-- Administrador: tudo menos aprovar.
INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT p.id, perm.chave
FROM public.perfis_acesso p
CROSS JOIN public.permissoes perm
WHERE p.nome = 'Administrador'
  AND perm.chave <> 'simulacoes.aprovar'
ON CONFLICT DO NOTHING;

-- Administrador e aprovador: tudo.
INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT p.id, perm.chave
FROM public.perfis_acesso p
CROSS JOIN public.permissoes perm
WHERE p.nome = 'Administrador e aprovador'
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- Migração dos usuários
-- ════════════════════════════════════════════════════════════════════════
--
-- Cada pessoa recebe o perfil equivalente ao que já tem. Ninguém ganha nem perde
-- acesso: nesta etapa nada consulta has_permission.
INSERT INTO public.usuario_perfil (user_id, perfil_id)
SELECT
  r.user_id,
  (SELECT id FROM public.perfis_acesso WHERE nome = CASE
     WHEN r.role = 'admin'   AND COALESCE(pr.is_aprovador, FALSE) THEN 'Administrador e aprovador'
     WHEN r.role = 'admin'                                        THEN 'Administrador'
     WHEN r.role = 'gerente'                                      THEN 'Gerente'
     ELSE 'Corretor'
   END)
FROM public.user_roles r
LEFT JOIN public.profiles pr ON pr.user_id = r.user_id
ON CONFLICT (user_id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- Conferência: a migração recusa em vez de conceder errado
-- ════════════════════════════════════════════════════════════════════════
--
-- Os quatro perfis cobrem as combinações existentes hoje. Se aparecer uma
-- combinação nova antes desta migração rodar — um gerente que também aprova, por
-- exemplo — não existe perfil para ela.
--
-- A tentação seria acrescentar 'simulacoes.aprovar' ao perfil dessa pessoa. Seria
-- errado: perfil é compartilhado, e isso daria a permissão aos SETE gerentes.
-- Melhor falhar aqui, alto e claro, do que conceder demais em silêncio.
DO $$
DECLARE
  sem_cobertura INTEGER;
  sem_perfil INTEGER;
BEGIN
  SELECT count(*) INTO sem_cobertura
  FROM public.profiles pr
  JOIN public.usuario_perfil up ON up.user_id = pr.user_id
  WHERE pr.is_aprovador = TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.perfil_permissoes pp
      WHERE pp.perfil_id = up.perfil_id AND pp.permissao = 'simulacoes.aprovar'
    );

  IF sem_cobertura > 0 THEN
    RAISE EXCEPTION
      'Migração abortada: % usuário(s) com is_aprovador ficaram num perfil que não concede simulacoes.aprovar. Crie o perfil correspondente antes de prosseguir.',
      sem_cobertura;
  END IF;

  SELECT count(*) INTO sem_perfil
  FROM public.user_roles r
  WHERE NOT EXISTS (SELECT 1 FROM public.usuario_perfil up WHERE up.user_id = r.user_id);

  IF sem_perfil > 0 THEN
    RAISE EXCEPTION
      'Migração abortada: % usuário(s) com papel não receberam perfil.', sem_perfil;
  END IF;
END $$;
