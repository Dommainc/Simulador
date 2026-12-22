-- Meta mensal por gerente (pacote 4 dos ajustes pós-atualização).
--
-- Só acrescenta uma tabela e duas funções: nada do que existe muda de comportamento.
-- O "atingido" usa simulacoes.cv_vendido_em, gravado pela leitura do CV (pacote 3).

BEGIN;

CREATE TABLE IF NOT EXISTS public.metas_gerente (
  gerente_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Sempre o dia 1 do mês.
  mes DATE NOT NULL CHECK (EXTRACT(DAY FROM mes) = 1),
  vgv_meta_centavos BIGINT NOT NULL DEFAULT 0 CHECK (vgv_meta_centavos >= 0),
  qtd_meta INTEGER NOT NULL DEFAULT 0 CHECK (qtd_meta >= 0),
  gravado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  gravado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (gerente_user_id, mes)
);

ALTER TABLE public.metas_gerente ENABLE ROW LEVEL SECURITY;

-- Lê: quem gerencia ou vê todas as simulações; o gerente, só as próprias.
DROP POLICY IF EXISTS metas_gerente_select ON public.metas_gerente;
CREATE POLICY metas_gerente_select ON public.metas_gerente
  FOR SELECT TO authenticated
  USING (
    gerente_user_id = auth.uid()
    OR (SELECT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas'))
    OR (SELECT public.has_permission(auth.uid(), 'simulacoes.ver_todas'))
  );

-- Grava: só quem gerencia todas as simulações.
DROP POLICY IF EXISTS metas_gerente_insert ON public.metas_gerente;
CREATE POLICY metas_gerente_insert ON public.metas_gerente
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')));

DROP POLICY IF EXISTS metas_gerente_update ON public.metas_gerente;
CREATE POLICY metas_gerente_update ON public.metas_gerente
  FOR UPDATE TO authenticated
  USING ((SELECT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')))
  WITH CHECK ((SELECT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')));

DROP POLICY IF EXISTS metas_gerente_delete ON public.metas_gerente;
CREATE POLICY metas_gerente_delete ON public.metas_gerente
  FOR DELETE TO authenticated
  USING ((SELECT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')));

REVOKE ALL ON public.metas_gerente FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.metas_gerente TO authenticated;

-- Quem grava e quando: sempre do servidor, nunca do que a tela manda.
CREATE OR REPLACE FUNCTION public.metas_gerente_carimbo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.gravado_por := auth.uid();
  NEW.gravado_em := now();
  NEW.mes := date_trunc('month', NEW.mes)::date;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS metas_gerente_carimbo ON public.metas_gerente;
CREATE TRIGGER metas_gerente_carimbo
  BEFORE INSERT OR UPDATE ON public.metas_gerente
  FOR EACH ROW EXECUTE FUNCTION public.metas_gerente_carimbo();

-- Uma simulação por pré-cadastro vendido no mês ("simulação válida"):
--   1) a que tem a reserva do CV gravada nela (dados_completos->>'reserva_cv_id' = cv_idreserva),
--      quando o simulador passar a registrar isso no banco;
--   2) senão, a última aprovada (aprovado_em);
--   3) senão, a última criada.
-- Mês da venda no horário de Brasília. Canceladas no simulador não contam.
CREATE OR REPLACE FUNCTION public.vendas_do_mes(p_mes DATE)
RETURNS TABLE (
  simulacao_id UUID,
  precadastro TEXT,
  corretor_user_id UUID,
  vgv_centavos BIGINT,
  vendido_em TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH candidatas AS (
    SELECT
      s.id,
      NULLIF(btrim(s.dados_completos->>'precadastro_id'), '') AS pre,
      COALESCE(s.corretor_user_id, s.user_id) AS corretor,
      ROUND(100 * GREATEST(
        COALESCE(s.valor_venda, 0)
          - CASE WHEN (s.dados_completos->'simulation_params'->>'discount') ~ '^[0-9]+(\.[0-9]+)?$'
                 THEN (s.dados_completos->'simulation_params'->>'discount')::numeric ELSE 0 END,
        0))::bigint AS vgv,
      s.cv_vendido_em,
      (s.dados_completos->>'reserva_cv_id') IS NOT NULL
        AND (s.dados_completos->>'reserva_cv_id') = s.cv_idreserva::text AS gerou_reserva,
      s.status = 'aprovada' AS aprovada,
      s.aprovado_em,
      s.created_at
    FROM public.simulacoes s
    WHERE s.cv_vendido_em IS NOT NULL
      AND s.status <> 'cancelada'
      AND (s.cv_vendido_em AT TIME ZONE 'America/Sao_Paulo')::date >= date_trunc('month', p_mes)::date
      AND (s.cv_vendido_em AT TIME ZONE 'America/Sao_Paulo')::date < (date_trunc('month', p_mes) + interval '1 month')::date
  )
  SELECT DISTINCT ON (c.pre) c.id, c.pre, c.corretor, c.vgv, c.cv_vendido_em
  FROM candidatas c
  WHERE c.pre IS NOT NULL
  ORDER BY c.pre, c.gerou_reserva DESC, c.aprovada DESC, c.aprovado_em DESC NULLS LAST, c.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.vendas_do_mes(DATE) FROM PUBLIC, anon, authenticated;

-- Meta x atingido de cada gerente no mês. O gerente é quem tem simulacoes.ver_do_time (e não
-- vê todas), e o time é o cvcrm_idtime do perfil: as vendas do próprio gerente contam no time.
-- Quem vê: gerenciar_todas / ver_todas veem todos; o gerente, só a própria linha.
CREATE OR REPLACE FUNCTION public.metas_do_mes(p_mes DATE)
RETURNS TABLE (
  gerente_user_id UUID,
  gerente_nome TEXT,
  vgv_meta_centavos BIGINT,
  qtd_meta INTEGER,
  vgv_atingido_centavos BIGINT,
  qtd_atingida INTEGER,
  pct_vgv NUMERIC,
  pct_qtd NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH quem AS (
    SELECT
      auth.uid() AS uid,
      public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')
        OR public.has_permission(auth.uid(), 'simulacoes.ver_todas') AS ve_todos
  ),
  gerentes AS (
    SELECT p.user_id, p.full_name, p.cvcrm_idtime
    FROM public.profiles p
    WHERE COALESCE(p.is_blocked, FALSE) = FALSE
      AND public.has_permission(p.user_id, 'simulacoes.ver_do_time')
      AND NOT public.has_permission(p.user_id, 'simulacoes.ver_todas')
      AND NOT public.has_permission(p.user_id, 'simulacoes.gerenciar_todas')
  ),
  vendas AS (
    SELECT v.*, c.cvcrm_idtime
    FROM public.vendas_do_mes(p_mes) v
    JOIN public.profiles c ON c.user_id = v.corretor_user_id
    WHERE c.cvcrm_idtime IS NOT NULL
  ),
  linhas AS (
    SELECT
      g.user_id,
      g.full_name,
      COALESCE(m.vgv_meta_centavos, 0) AS vgv_meta,
      COALESCE(m.qtd_meta, 0) AS qtd_meta,
      COALESCE((SELECT SUM(v.vgv_centavos) FROM vendas v WHERE v.cvcrm_idtime = g.cvcrm_idtime), 0)::bigint AS vgv_ok,
      COALESCE((SELECT COUNT(*) FROM vendas v WHERE v.cvcrm_idtime = g.cvcrm_idtime), 0)::int AS qtd_ok
    FROM gerentes g
    LEFT JOIN public.metas_gerente m ON m.gerente_user_id = g.user_id AND m.mes = date_trunc('month', p_mes)::date
  )
  SELECT
    l.user_id, l.full_name, l.vgv_meta, l.qtd_meta, l.vgv_ok, l.qtd_ok,
    CASE WHEN l.vgv_meta > 0 THEN ROUND(100.0 * l.vgv_ok / l.vgv_meta, 1) END,
    CASE WHEN l.qtd_meta > 0 THEN ROUND(100.0 * l.qtd_ok / l.qtd_meta, 1) END
  FROM linhas l, quem q
  WHERE q.uid IS NOT NULL
    AND (q.ve_todos OR l.user_id = q.uid)
    -- Na tabela de todos, só quem tem meta ou venda no mês.
    AND (l.user_id = q.uid OR l.vgv_meta > 0 OR l.qtd_meta > 0 OR l.qtd_ok > 0)
  ORDER BY l.full_name;
$$;

REVOKE ALL ON FUNCTION public.metas_do_mes(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.metas_do_mes(DATE) TO authenticated;

COMMIT;
