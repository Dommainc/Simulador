-- Andamento do cliente no CV (pacote 3 dos ajustes pós-atualização).
--
-- A função cv-andamento lê no CVDW as listas de pré-cadastros e de reservas (só leitura)
-- e grava aqui a etapa de cada simulação que tem pré-cadastro. Só acrescenta colunas e
-- uma tabela de configuração: nada do que já existe muda de comportamento.

BEGIN;

ALTER TABLE public.simulacoes
  ADD COLUMN IF NOT EXISTS cv_etapa TEXT,
  ADD COLUMN IF NOT EXISTS cv_etapa_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cv_idreserva INTEGER,
  ADD COLUMN IF NOT EXISTS cv_vendido_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cv_consultado_em TIMESTAMPTZ;

COMMENT ON COLUMN public.simulacoes.cv_etapa IS 'Situação no CV: a da reserva ligada ao pré-cadastro, se houver; senão, a do pré-cadastro.';
COMMENT ON COLUMN public.simulacoes.cv_vendido_em IS 'Primeira vez que a reserva chegou a uma situação de venda (cv_andamento_config.situacoes_venda).';

-- A proteção dos campos cv_* (gatilhos em simulacoes) fica em 20261218d_andamento_cv_protecao.sql,
-- aplicada à parte, porque roda em todo salvamento de simulação.

-- Configuração e estado da leitura (uma linha só).
CREATE TABLE IF NOT EXISTS public.cv_andamento_config (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  -- Situações de RESERVA que contam como venda (idsituacao do CV). 3 = "Vendida".
  situacoes_venda INTEGER[] NOT NULL DEFAULT '{3}',
  -- Situações de reserva já vistas no CV: [{ "id": 3, "nome": "Vendida" }, ...] (para a lista do painel).
  situacoes_conhecidas JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Até onde a leitura incremental já foi (referencia_data do CVDW, horário de Brasília).
  ref_precadastros TEXT,
  ref_reservas TEXT,
  sincronizado_em TIMESTAMPTZ,
  ultimo_erro TEXT,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.cv_andamento_config (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.cv_andamento_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cv_andamento_config_select ON public.cv_andamento_config;
CREATE POLICY cv_andamento_config_select ON public.cv_andamento_config
  FOR SELECT TO authenticated USING (TRUE);

-- Pela tela, só a lista de situações de venda muda (e só por quem executa a sincronização).
DROP POLICY IF EXISTS cv_andamento_config_update ON public.cv_andamento_config;
CREATE POLICY cv_andamento_config_update ON public.cv_andamento_config
  FOR UPDATE TO authenticated
  USING ((SELECT public.has_permission(auth.uid(), 'sincronizacao.executar')))
  WITH CHECK ((SELECT public.has_permission(auth.uid(), 'sincronizacao.executar')));

REVOKE ALL ON public.cv_andamento_config FROM anon;
GRANT SELECT ON public.cv_andamento_config TO authenticated;
GRANT UPDATE (situacoes_venda, atualizado_em) ON public.cv_andamento_config TO authenticated;

COMMIT;
