-- Sincronização automática com o CVCRM.
--
-- Até aqui a sincronização era um botão no painel: alguém precisava lembrar de
-- clicar, e o cadastro de corretores/times/gerentes acontece com frequência.
-- Este arquivo cria o que falta para ela rodar sozinha com segurança.
--
-- A decisão que orienta o desenho: o robô só faz o que é ADITIVO (criar conta,
-- vincular time). Tirar acesso de alguém fica numa fila para um humano aprovar.
-- O motivo é concreto — a busca no CVCRM é paginada e, se uma página falhar, a
-- lista volta incompleta; quem ficou de fora parece ter saído da empresa. Rodando
-- no botão, o admin lê o relatório e percebe. Rodando de madrugada, bloquearia a
-- equipe comercial inteira sem ninguém ver.

-- ════════════════════════════════════════════════════════════════════════
-- Fila de bloqueios sugeridos
-- ════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.cvcrm_bloqueios_sugeridos (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  motivo          TEXT NOT NULL,
  detectado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- pendente: aguardando decisão | aplicado: admin bloqueou | dispensado: admin
  -- recusou | resolvido: voltou a aparecer no CVCRM antes de alguém decidir
  situacao        TEXT NOT NULL DEFAULT 'pendente'
                  CHECK (situacao IN ('pendente', 'aplicado', 'dispensado', 'resolvido')),
  decidido_por    UUID REFERENCES auth.users(id),
  decidido_em     TIMESTAMPTZ
);

-- Um usuário não deve acumular várias sugestões pendentes a cada execução
-- horária. O índice parcial deixa o upsert idempotente.
CREATE UNIQUE INDEX IF NOT EXISTS cvcrm_bloqueios_sugeridos_pendente_unico
  ON public.cvcrm_bloqueios_sugeridos (user_id)
  WHERE situacao = 'pendente';

ALTER TABLE public.cvcrm_bloqueios_sugeridos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins gerenciam bloqueios sugeridos" ON public.cvcrm_bloqueios_sugeridos;
CREATE POLICY "Admins gerenciam bloqueios sugeridos" ON public.cvcrm_bloqueios_sugeridos
  FOR ALL USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- ════════════════════════════════════════════════════════════════════════
-- Histórico de execuções
-- ════════════════════════════════════════════════════════════════════════
--
-- Sem isso, uma sincronização automática que parasse de rodar passaria
-- despercebida: ninguém sente falta do que não vê. O painel mostra a última
-- execução, e uma execução incompleta fica registrada com o motivo.
CREATE TABLE IF NOT EXISTS public.cvcrm_sync_execucoes (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  iniciada_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  concluida_em        TIMESTAMPTZ,
  -- 'agendada' (pg_cron) ou 'manual' (botão do painel)
  origem              TEXT NOT NULL DEFAULT 'agendada' CHECK (origem IN ('agendada', 'manual')),
  sucesso             BOOLEAN,
  -- Falso quando alguma página da API falhou: nesse caso nada é sugerido para
  -- bloqueio, porque a ausência de um corretor na lista não é confiável.
  busca_completa      BOOLEAN,
  corretores_no_cvcrm INTEGER,
  contas_criadas      INTEGER DEFAULT 0,
  vinculos_atualizados INTEGER DEFAULT 0,
  bloqueios_sugeridos INTEGER DEFAULT 0,
  falhas              INTEGER DEFAULT 0,
  detalhe             JSONB
);

CREATE INDEX IF NOT EXISTS cvcrm_sync_execucoes_recentes
  ON public.cvcrm_sync_execucoes (iniciada_em DESC);

ALTER TABLE public.cvcrm_sync_execucoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins leem execucoes de sync" ON public.cvcrm_sync_execucoes;
CREATE POLICY "Admins leem execucoes de sync" ON public.cvcrm_sync_execucoes
  FOR SELECT USING (has_role(auth.uid(), 'admin'));

-- ════════════════════════════════════════════════════════════════════════
-- Gerentes detectados no CVCRM
-- ════════════════════════════════════════════════════════════════════════
--
-- Gerente no CVCRM é `usuario`, não corretor: aparece no array `usuarios` de
-- /gestoes-time/{id}, com idusuario, nome, categoria e nível — sem e-mail. Por
-- isso não entra na sincronização por e-mail que vale para corretores.
--
-- O que dá para fazer sem e-mail é DETECTAR: o time X tem o gerente Y no CVCRM e
-- nenhuma conta do simulador vinculada a esse time. Isso vira uma pendência
-- visível no painel em vez de ficar dependendo de alguém lembrar.
--
-- Promover a gerente continua sendo ato humano: o papel dá acesso aos dados
-- pessoais dos clientes de um time inteiro, e conceder isso automaticamente a
-- partir de um cadastro externo é risco que não compensa.
CREATE TABLE IF NOT EXISTS public.cvcrm_gerentes_detectados (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idusuario         TEXT NOT NULL,
  nome              TEXT NOT NULL,
  idtime            TEXT NOT NULL,
  time_nome         TEXT,
  -- Preenchido quando (e se) o CVCRM expuser e-mail para usuários; nulo enquanto
  -- o pareamento depender de decisão humana.
  email             TEXT,
  -- Conta do simulador que o admin apontou como sendo esta pessoa.
  user_id           UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  situacao          TEXT NOT NULL DEFAULT 'pendente'
                    CHECK (situacao IN ('pendente', 'vinculado', 'ignorado')),
  detectado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS cvcrm_gerentes_detectados_unico
  ON public.cvcrm_gerentes_detectados (idusuario, idtime);

ALTER TABLE public.cvcrm_gerentes_detectados ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins gerenciam gerentes detectados" ON public.cvcrm_gerentes_detectados;
CREATE POLICY "Admins gerenciam gerentes detectados" ON public.cvcrm_gerentes_detectados
  FOR ALL USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));
