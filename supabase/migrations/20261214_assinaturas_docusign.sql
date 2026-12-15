-- Assinatura eletrônica da intenção de compra (DocuSign).
--
-- Um registro por envelope. Quem enxerga a simulação enxerga o andamento da assinatura;
-- só a função `docusign` (chave de serviço) grava. O navegador não escreve aqui.

CREATE TABLE IF NOT EXISTS public.assinaturas_simulacao (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  simulacao_id  UUID NOT NULL REFERENCES public.simulacoes(id) ON DELETE CASCADE,
  envelope_id   TEXT NOT NULL,
  status        TEXT NOT NULL
                CHECK (status IN ('enviado', 'em_assinatura', 'assinado', 'recusado', 'anulado', 'falhou')),
  -- [{ ordem, nome, email, status, assinadoEm }]
  signatarios   JSONB NOT NULL DEFAULT '[]'::jsonb,
  enviado_por   UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  enviado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Um envelope ativo (ou já assinado) por simulação. Recusado, anulado e com falha podem ser
-- enviados de novo: o registro antigo fica como histórico.
CREATE UNIQUE INDEX IF NOT EXISTS assinaturas_simulacao_ativa_uq
  ON public.assinaturas_simulacao (simulacao_id)
  WHERE status IN ('enviado', 'em_assinatura', 'assinado');

CREATE UNIQUE INDEX IF NOT EXISTS assinaturas_simulacao_envelope_uq
  ON public.assinaturas_simulacao (envelope_id);

ALTER TABLE public.assinaturas_simulacao ENABLE ROW LEVEL SECURITY;

-- Leitura: quem enxerga a simulação (a subconsulta respeita a RLS de `simulacoes`).
-- Sem política de INSERT/UPDATE/DELETE: gravar só com a chave de serviço.
DROP POLICY IF EXISTS assinaturas_simulacao_select ON public.assinaturas_simulacao;
CREATE POLICY assinaturas_simulacao_select ON public.assinaturas_simulacao
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.simulacoes s WHERE s.id = simulacao_id));

-- O Supabase concede tudo a `authenticated` por padrão em tabelas novas: tira e devolve só a leitura.
REVOKE ALL ON public.assinaturas_simulacao FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.assinaturas_simulacao TO authenticated;

-- Quem pode enviar, anular e acompanhar a assinatura: a mesma regra de EDITAR a simulação
-- (política `simulacoes_update`): o autor, quem gerencia todas, quem aprova e o gerente do
-- time. O corretor vinculado só consulta. Chamada pela função `docusign` com a chave de
-- serviço; não fica aberta ao navegador.
CREATE OR REPLACE FUNCTION public.pode_gerir_simulacao(_usuario UUID, _simulacao UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.simulacoes s
    WHERE s.id = _simulacao
      AND _usuario IS NOT NULL
      AND (
        s.user_id = _usuario
        OR public.has_permission(_usuario, 'simulacoes.gerenciar_todas')
        OR public.pode_aprovar(_usuario)
        OR (
          public.has_permission(_usuario, 'simulacoes.ver_do_time')
          AND public.gerente_ve_simulacao(_usuario, s.user_id)
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.pode_gerir_simulacao(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pode_gerir_simulacao(UUID, UUID) TO service_role;
