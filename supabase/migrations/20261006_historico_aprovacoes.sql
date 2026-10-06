-- Histórico de aprovações da simulação.
--
-- Hoje `simulacoes` guarda só a decisão ATUAL (aprovado_por, aprovado_em,
-- motivo_rejeicao) e cada transição apaga a anterior; quem rejeitou nunca é
-- gravado. Esta migration cria um registro permanente, somente de inclusão, de
-- cada mudança de status: enviada, aprovada, rejeitada, voltou a rascunho.
--
-- É puramente aditiva: não altera `simulacoes`, suas policies, o gatilho de
-- transição nem as permissões. Quem grava é um gatilho no banco, então vale para
-- qualquer tela ou caminho que mude o status.
--
-- O nome de quem agiu é gravado junto do evento: um corretor só lê o próprio
-- perfil, e sem a cópia não veria quem aprovou. Também preserva o registro se a
-- pessoa for renomeada ou removida.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia de `simulacoes`, para conferir no fim que nada nela mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_historico AS
SELECT id, status, aprovado_por, aprovado_em, motivo_rejeicao
FROM public.simulacoes;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Tabela
-- ════════════════════════════════════════════════════════════════════════
--
-- Sem FOREIGN KEY para `simulacoes` de propósito: um administrador com
-- `excluir_de_terceiros` pode apagar até uma simulação aprovada, e uma cascata
-- levaria junto o registro de quem a aprovou. `cliente_nome` e `empreendimento`
-- são cópias do momento para a linha continuar legível sem a simulação.
CREATE TABLE public.simulacao_historico (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  simulacao_id    uuid        NOT NULL,
  evento          text        NOT NULL
                    CHECK (evento IN ('enviada', 'aprovada', 'rejeitada', 'voltou_a_rascunho')),
  usuario_id      uuid,
  usuario_nome    text,
  motivo          text,
  cliente_nome    text,
  empreendimento  text,
  criado_em       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX simulacao_historico_por_simulacao
  ON public.simulacao_historico (simulacao_id, criado_em DESC);

COMMENT ON TABLE public.simulacao_historico IS
  'Registro permanente e somente de inclusão das mudanças de status de cada simulação. '
  'Gravado por gatilho; ninguém escreve pelo app.';

-- ════════════════════════════════════════════════════════════════════════
-- 2. Quem lê, quem escreve
-- ════════════════════════════════════════════════════════════════════════
ALTER TABLE public.simulacao_historico ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.simulacao_historico FROM anon, authenticated;
GRANT SELECT ON public.simulacao_historico TO authenticated;

-- Quem enxerga a simulação enxerga o histórico dela: o EXISTS consulta
-- `simulacoes`, que já aplica as regras de visibilidade (dono, time, aprovador,
-- ver todas). As linhas de simulações já excluídas ficam para quem vê todas.
CREATE POLICY "simulacao_historico_leitura" ON public.simulacao_historico
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.simulacoes s WHERE s.id = simulacao_historico.simulacao_id)
    OR public.has_permission(auth.uid(), 'simulacoes.ver_todas')
    OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
  );

-- Sem policy de INSERT/UPDATE/DELETE: usuários logados não escrevem. Somente o
-- gatilho abaixo (SECURITY DEFINER) insere.

-- Imutável de verdade, nem a chave de serviço altera. Corrigir um registro exige
-- uma migration que desliga este gatilho de propósito.
CREATE OR REPLACE FUNCTION public.impede_alterar_historico_simulacao()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'O histórico de aprovações é somente de inclusão: não pode ser alterado nem apagado.'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER trg_impede_alterar_historico_simulacao
  BEFORE UPDATE OR DELETE ON public.simulacao_historico
  FOR EACH ROW EXECUTE FUNCTION public.impede_alterar_historico_simulacao();

-- ════════════════════════════════════════════════════════════════════════
-- 3. Importação das aprovações que já existem
-- ════════════════════════════════════════════════════════════════════════
--
-- Só as aprovadas, que têm autor e data verdadeiros. Rejeitadas (só o motivo,
-- sem autor nem data) e aguardando (sem data de envio) não ganham eventos
-- inventados: o histórico delas começa na próxima ação.
INSERT INTO public.simulacao_historico
  (simulacao_id, evento, usuario_id, usuario_nome, cliente_nome, empreendimento, criado_em)
SELECT s.id, 'aprovada', s.aprovado_por, COALESCE(p.full_name, p.email),
       s.cliente_nome, s.empreendimento, s.aprovado_em
FROM public.simulacoes s
LEFT JOIN public.profiles p ON p.user_id = s.aprovado_por
WHERE s.status = 'aprovada'
  AND s.aprovado_por IS NOT NULL
  AND s.aprovado_em IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.simulacao_historico h WHERE h.simulacao_id = s.id);

-- ════════════════════════════════════════════════════════════════════════
-- 4. Gatilho que grava a partir de agora
-- ════════════════════════════════════════════════════════════════════════
--
-- Não engole erros: falhar em silêncio deixaria um buraco num registro cuja
-- razão de existir é não ter buracos.
CREATE OR REPLACE FUNCTION public.registra_historico_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_evento  text;
  v_autor   uuid;
  v_nome    text;
BEGIN
  v_evento := CASE NEW.status
    WHEN 'aguardando_aprovacao' THEN 'enviada'
    WHEN 'aprovada'             THEN 'aprovada'
    WHEN 'rejeitada'            THEN 'rejeitada'
    WHEN 'rascunho'             THEN 'voltou_a_rascunho'
  END;

  IF v_evento IS NULL THEN
    RETURN NEW;
  END IF;

  -- auth.uid() nulo é a chave de serviço (função do servidor ou migration).
  -- Numa aprovação feita assim, o autor registrado em aprovado_por ainda vale.
  v_autor := COALESCE(auth.uid(), CASE WHEN v_evento = 'aprovada' THEN NEW.aprovado_por END);

  IF v_autor IS NOT NULL THEN
    SELECT COALESCE(p.full_name, p.email) INTO v_nome
    FROM public.profiles p WHERE p.user_id = v_autor;
  ELSE
    v_nome := 'Sistema';
  END IF;

  INSERT INTO public.simulacao_historico
    (simulacao_id, evento, usuario_id, usuario_nome, motivo, cliente_nome, empreendimento)
  VALUES
    (NEW.id, v_evento, v_autor, v_nome,
     CASE WHEN v_evento = 'rejeitada' THEN NEW.motivo_rejeicao END,
     NEW.cliente_nome, NEW.empreendimento);

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_registra_historico_simulacao
  AFTER UPDATE ON public.simulacoes
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.registra_historico_simulacao();

-- ════════════════════════════════════════════════════════════════════════
-- 5. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  esperadas   integer;
  importadas  integer;
  alteradas   integer;
BEGIN
  -- Todas as aprovações com autor e data entraram, e só elas.
  SELECT count(*) INTO esperadas
  FROM public.simulacoes
  WHERE status = 'aprovada' AND aprovado_por IS NOT NULL AND aprovado_em IS NOT NULL;

  SELECT count(*) INTO importadas FROM public.simulacao_historico;

  IF importadas <> esperadas THEN
    RAISE EXCEPTION 'Migração abortada: % aprovação(ões) esperada(s), % importada(s).', esperadas, importadas;
  END IF;

  -- `simulacoes` ficou exatamente como estava.
  SELECT count(*) INTO alteradas
  FROM _antes_historico a
  FULL JOIN public.simulacoes s ON s.id = a.id
  WHERE a.id IS NULL OR s.id IS NULL
     OR a.status IS DISTINCT FROM s.status
     OR a.aprovado_por IS DISTINCT FROM s.aprovado_por
     OR a.aprovado_em IS DISTINCT FROM s.aprovado_em
     OR a.motivo_rejeicao IS DISTINCT FROM s.motivo_rejeicao;

  IF alteradas > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % simulação(ões) mudaram de estado.', alteradas;
  END IF;
END $$;

COMMIT;
