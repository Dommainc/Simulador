-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita, depois das migrations do módulo de comissões
-- (20261201_comissoes_permissoes.sql e 20261201b_comissoes_modulo.sql).
-- Fila de substituição da PRC pela NF no Sienge. A tela grava o pedido; o robô (robo-sienge/) o executa com a service
-- role. Desenho: docs/superpowers/specs/2026-12-10-substituicao-prc-nf-robo-design.md
BEGIN;

CREATE TABLE IF NOT EXISTS public.comissoes_sienge_substituicoes (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  documento_prc  TEXT NOT NULL,
  bill_id_prc    BIGINT,
  documento_nf   TEXT NOT NULL,
  bill_id_nf     BIGINT,
  numero_os      TEXT NOT NULL,
  beneficiario   TEXT NOT NULL DEFAULT '',
  valor_centavos BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pendente'
                 CHECK (status IN ('pendente', 'executando', 'concluido', 'erro')),
  tentativas     INTEGER NOT NULL DEFAULT 0,
  mensagem       TEXT,
  print_caminho  TEXT,
  teste_seco     BOOLEAN NOT NULL DEFAULT FALSE,
  solicitado_por UUID DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE SET NULL,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT now(),
  iniciado_em    TIMESTAMPTZ,
  concluido_em   TIMESTAMPTZ
);

-- No máximo um pedido ativo por PRC.
CREATE UNIQUE INDEX IF NOT EXISTS comissoes_sienge_substituicoes_um_ativo
  ON public.comissoes_sienge_substituicoes (documento_prc) WHERE status IN ('pendente', 'executando');
CREATE INDEX IF NOT EXISTS comissoes_sienge_substituicoes_fila
  ON public.comissoes_sienge_substituicoes (criado_em) WHERE status = 'pendente';

ALTER TABLE public.comissoes_sienge_substituicoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "comissoes_substituicoes_ler" ON public.comissoes_sienge_substituicoes
  FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));

CREATE POLICY "comissoes_substituicoes_criar" ON public.comissoes_sienge_substituicoes
  FOR INSERT TO authenticated
  WITH CHECK (status IN ('pendente', 'erro') AND (SELECT has_permission(auth.uid(), 'comissoes.enviar')));

-- "Tentar de novo": só o que deu erro, ou passou apenas em teste seco, volta para a fila. Sem DELETE.
CREATE POLICY "comissoes_substituicoes_tentar_de_novo" ON public.comissoes_sienge_substituicoes
  FOR UPDATE TO authenticated
  USING ((status = 'erro' OR (status = 'concluido' AND teste_seco)) AND (SELECT has_permission(auth.uid(), 'comissoes.enviar')))
  WITH CHECK (status IN ('pendente', 'erro') AND (SELECT has_permission(auth.uid(), 'comissoes.enviar')));

NOTIFY pgrst, 'reload schema';
COMMIT;
