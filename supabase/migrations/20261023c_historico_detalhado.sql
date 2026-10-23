-- Histórico de alterações com o "de → para" de cada campo.
--
-- Até aqui o evento 'editada' guardava só "Campos alterados: dados da proposta
-- (...)". Agora o gatilho de alteração guarda também o conteúdo antes e depois
-- do salvamento, numa tabela à parte, e a tela calcula o que mudou campo a campo.
--
-- Os valores ficam numa tabela separada (e não em simulacao_historico) porque
-- quem tem só "Ver histórico de aprovação" continua vendo quem e quando, mas não
-- os valores: a leitura desta tabela exige a permissão nova
-- `simulacoes.ver_alteracoes`, que nasce só no perfil Administrador.
--
-- Não altera `simulacoes` nem as linhas já gravadas do histórico. Alterações
-- anteriores a esta migration continuam sem detalhes.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 0. Fotografia, para conferir no fim que nada em simulacoes mudou
-- ════════════════════════════════════════════════════════════════════════
CREATE TEMP TABLE _antes_historico_detalhado AS
SELECT id, status, dados_completos, cliente_nome, valor_venda
FROM public.simulacoes;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Permissão
-- ════════════════════════════════════════════════════════════════════════
INSERT INTO public.permissoes (chave, grupo, rotulo, descricao, ordem) VALUES
  ('simulacoes.ver_alteracoes', 'Simulações', 'Ver detalhes das alterações',
   'No histórico da simulação, ver o valor antigo e o novo de cada campo alterado após salvar. Exige também "Ver histórico de aprovação".', 38)
ON CONFLICT (chave) DO UPDATE
  SET grupo = EXCLUDED.grupo,
      rotulo = EXCLUDED.rotulo,
      descricao = EXCLUDED.descricao,
      ordem = EXCLUDED.ordem;

INSERT INTO public.perfil_permissoes (perfil_id, permissao)
SELECT id, 'simulacoes.ver_alteracoes' FROM public.perfis_acesso WHERE nome = 'Administrador'
ON CONFLICT DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════
-- 2. Tabela dos valores antes e depois
-- ════════════════════════════════════════════════════════════════════════
--
-- Sem FOREIGN KEY para `simulacoes`, como simulacao_historico: excluir a
-- simulação não apaga o registro do que foi alterado nela.
CREATE TABLE public.simulacao_alteracoes (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  historico_id  uuid        NOT NULL REFERENCES public.simulacao_historico (id),
  simulacao_id  uuid        NOT NULL,
  antes         jsonb       NOT NULL,
  depois        jsonb       NOT NULL,
  criado_em     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX simulacao_alteracoes_por_simulacao
  ON public.simulacao_alteracoes (simulacao_id, criado_em DESC);

COMMENT ON TABLE public.simulacao_alteracoes IS
  'Conteúdo antes e depois de cada alteração de simulação (evento editada do histórico). '
  'Gravado por gatilho, somente de inclusão; leitura exige simulacoes.ver_alteracoes.';

ALTER TABLE public.simulacao_alteracoes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.simulacao_alteracoes FROM anon, authenticated;
GRANT SELECT ON public.simulacao_alteracoes TO authenticated;

-- Mesma visibilidade do histórico, mais a permissão nova.
CREATE POLICY "simulacao_alteracoes_leitura" ON public.simulacao_alteracoes
  FOR SELECT
  USING (
    public.has_permission(auth.uid(), 'simulacoes.ver_alteracoes')
    AND public.has_permission(auth.uid(), 'simulacoes.ver_historico')
    AND (
      EXISTS (SELECT 1 FROM public.simulacoes s WHERE s.id = simulacao_alteracoes.simulacao_id)
      OR public.has_permission(auth.uid(), 'simulacoes.ver_todas')
      OR public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
    )
  );

-- Sem policy de escrita; e imutável como o histórico.
CREATE TRIGGER trg_impede_alterar_alteracoes_simulacao
  BEFORE UPDATE OR DELETE ON public.simulacao_alteracoes
  FOR EACH ROW EXECUTE FUNCTION public.impede_alterar_historico_simulacao();

-- ════════════════════════════════════════════════════════════════════════
-- 3. Gatilho de alteração passa a guardar antes e depois
-- ════════════════════════════════════════════════════════════════════════
--
-- Mesmos campos e mesma condição de disparo de antes; só acrescenta a linha em
-- simulacao_alteracoes ligada ao evento.
CREATE OR REPLACE FUNCTION public.registra_alteracao_simulacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_autor     uuid;
  v_nome      text;
  v_campos    text[] := ARRAY[]::text[];
  v_historico uuid;
BEGIN
  IF NEW.dados_completos IS DISTINCT FROM OLD.dados_completos THEN
    v_campos := array_append(v_campos, 'dados da proposta (clientes, imóvel, valores, fluxo)');
  END IF;
  IF NEW.cliente_nome IS DISTINCT FROM OLD.cliente_nome THEN
    v_campos := array_append(v_campos, 'cliente');
  END IF;
  IF NEW.empreendimento IS DISTINCT FROM OLD.empreendimento THEN
    v_campos := array_append(v_campos, 'empreendimento');
  END IF;
  IF NEW.valor_venda IS DISTINCT FROM OLD.valor_venda THEN
    v_campos := array_append(v_campos, 'valor de venda');
  END IF;
  IF NEW.pro_soluto_final IS DISTINCT FROM OLD.pro_soluto_final THEN
    v_campos := array_append(v_campos, 'pró-soluto');
  END IF;

  IF cardinality(v_campos) = 0 THEN
    RETURN NEW;
  END IF;

  v_autor := auth.uid();
  IF v_autor IS NOT NULL THEN
    SELECT COALESCE(p.full_name, p.email) INTO v_nome FROM public.profiles p WHERE p.user_id = v_autor;
  ELSE
    v_nome := 'Sistema';
  END IF;

  INSERT INTO public.simulacao_historico
    (simulacao_id, evento, usuario_id, usuario_nome, motivo, cliente_nome, empreendimento)
  VALUES
    (NEW.id, 'editada', v_autor, v_nome,
     'Campos alterados: ' || array_to_string(v_campos, ', '),
     NEW.cliente_nome, NEW.empreendimento)
  RETURNING id INTO v_historico;

  INSERT INTO public.simulacao_alteracoes (historico_id, simulacao_id, antes, depois)
  VALUES (
    v_historico, NEW.id,
    jsonb_build_object(
      'dados_completos', OLD.dados_completos, 'cliente_nome', OLD.cliente_nome,
      'empreendimento', OLD.empreendimento, 'valor_venda', OLD.valor_venda,
      'pro_soluto_final', OLD.pro_soluto_final
    ),
    jsonb_build_object(
      'dados_completos', NEW.dados_completos, 'cliente_nome', NEW.cliente_nome,
      'empreendimento', NEW.empreendimento, 'valor_venda', NEW.valor_venda,
      'pro_soluto_final', NEW.pro_soluto_final
    )
  );

  RETURN NEW;
END;
$$;

-- ════════════════════════════════════════════════════════════════════════
-- 4. Conferência
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  mudou        integer;
  fora_do_admin integer;
BEGIN
  SELECT count(*) INTO mudou
  FROM _antes_historico_detalhado a
  FULL JOIN public.simulacoes s ON s.id = a.id
  WHERE a.id IS NULL OR s.id IS NULL
     OR a.status IS DISTINCT FROM s.status
     OR a.dados_completos IS DISTINCT FROM s.dados_completos
     OR a.cliente_nome IS DISTINCT FROM s.cliente_nome
     OR a.valor_venda IS DISTINCT FROM s.valor_venda;
  IF mudou > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % simulação(ões) mudaram.', mudou;
  END IF;

  -- A permissão nova nasce só no Administrador.
  SELECT count(*) INTO fora_do_admin
  FROM public.perfil_permissoes pp
  JOIN public.perfis_acesso pa ON pa.id = pp.perfil_id
  WHERE pp.permissao = 'simulacoes.ver_alteracoes' AND pa.nome <> 'Administrador';
  IF fora_do_admin > 0 THEN
    RAISE EXCEPTION 'Migração abortada: % perfil(is) além do Administrador receberam simulacoes.ver_alteracoes.', fora_do_admin;
  END IF;
END $$;

COMMIT;
