-- ESCRITA, MAS NÃO APLICADA. Só entra no banco com autorização explícita (e primeiro num projeto de teste).
-- Módulo de comissões: as tabelas do Domma Pay (migrations 20261112…20261125 de lá) com prefixo comissoes_, e o
-- RLS pelas permissões do simulador em vez de eh_autorizado()/eh_admin():
--   ler (gestão)         = comissoes.lancar OU comissoes.enviar OU comissoes.configurar
--   gravar cadastros     = comissoes.configurar
--   estado de envio      = comissoes.enviar (chaves sienge_titulo_*, sienge_os_*, comissoes_pagamento_*)
-- O corretor (comissoes.ver_proprias) NÃO lê estas tabelas: o portal é servido pelo servidor (hoje
-- dev/comissoesLocal.ts; em produção, uma edge function), que devolve só a parte dele, sem CPF, banco ou regras.
-- Valores em centavos (bigint). Percentuais em pontos (4.2 = 4,2%).
BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE OR REPLACE FUNCTION public.comissoes_pode_ler()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_permission(auth.uid(), 'comissoes.lancar')
      OR public.has_permission(auth.uid(), 'comissoes.enviar')
      OR public.has_permission(auth.uid(), 'comissoes.configurar');
$$;

CREATE OR REPLACE FUNCTION public.comissoes_tocar_atualizado_em()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.comissoes_marcar_quem_alterou()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE quem TEXT := lower(coalesce(auth.jwt() ->> 'email', ''));
BEGIN
  IF quem <> '' THEN NEW.atualizado_por := quem; END IF;
  RETURN NEW;
END;
$$;

-- ── Regras ─────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.comissoes_regras (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('comissao', 'premio')),
  canal TEXT NOT NULL CHECK (canal IN ('house', 'imob')),
  variante TEXT,
  empreendimento_chave TEXT,
  vigencia_inicio DATE NOT NULL,
  vigencia_fim DATE,
  domma_minimo_centavos BIGINT CHECK (domma_minimo_centavos IS NULL OR domma_minimo_centavos >= 0),
  ativa BOOLEAN NOT NULL DEFAULT TRUE,
  enviar_sienge BOOLEAN NOT NULL DEFAULT FALSE,
  dia_pagamento INTEGER CHECK (dia_pagamento BETWEEN 1 AND 28),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (vigencia_fim IS NULL OR vigencia_fim >= vigencia_inicio),
  CONSTRAINT comissoes_regras_sem_conflito EXCLUDE USING gist (
    tipo WITH =, canal WITH =, (coalesce(variante, '')) WITH =, (coalesce(empreendimento_chave, '')) WITH =,
    daterange(vigencia_inicio, vigencia_fim, '[]') WITH &&
  ) WHERE (ativa)
);
CREATE TRIGGER comissoes_regras_atualizado_em BEFORE UPDATE ON public.comissoes_regras
  FOR EACH ROW EXECUTE FUNCTION public.comissoes_tocar_atualizado_em();

-- ── Beneficiários ──────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.comissoes_beneficiarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo TEXT NOT NULL CHECK (tipo IN ('corretor', 'usuario', 'imobiliaria', 'fixo')),
  id_cv TEXT,
  nome TEXT NOT NULL,
  documento TEXT,
  banco TEXT, agencia TEXT, conta TEXT, titular TEXT, pix TEXT,
  codigo_sienge INTEGER,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  sincronizado_em TIMESTAMPTZ,
  banco_consultado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por TEXT,
  CHECK (tipo = 'fixo' OR id_cv IS NOT NULL),
  CONSTRAINT comissoes_beneficiarios_tipo_id_cv_key UNIQUE (tipo, id_cv)
);
CREATE UNIQUE INDEX comissoes_beneficiarios_fixo_unico ON public.comissoes_beneficiarios (lower(nome)) WHERE tipo = 'fixo';
CREATE TRIGGER comissoes_beneficiarios_atualizado_em BEFORE UPDATE ON public.comissoes_beneficiarios
  FOR EACH ROW EXECUTE FUNCTION public.comissoes_tocar_atualizado_em();
CREATE TRIGGER comissoes_beneficiarios_marcar_quem BEFORE INSERT OR UPDATE ON public.comissoes_beneficiarios
  FOR EACH ROW EXECUTE FUNCTION public.comissoes_marcar_quem_alterou();

CREATE TABLE public.comissoes_beneficiarios_pix_historico (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  beneficiario_id UUID NOT NULL REFERENCES public.comissoes_beneficiarios (id) ON DELETE CASCADE,
  pix_anterior TEXT, pix_novo TEXT, alterado_por TEXT,
  alterado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.comissoes_registrar_troca_de_pix()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE quem TEXT := lower(coalesce(auth.jwt() ->> 'email', ''));
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.pix, '') <> '' THEN
      INSERT INTO public.comissoes_beneficiarios_pix_historico (beneficiario_id, pix_anterior, pix_novo, alterado_por) VALUES (NEW.id, NULL, NEW.pix, quem);
    END IF;
  ELSIF coalesce(OLD.pix, '') IS DISTINCT FROM coalesce(NEW.pix, '') THEN
    INSERT INTO public.comissoes_beneficiarios_pix_historico (beneficiario_id, pix_anterior, pix_novo, alterado_por) VALUES (NEW.id, OLD.pix, NEW.pix, quem);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER comissoes_beneficiarios_historico_pix AFTER INSERT OR UPDATE ON public.comissoes_beneficiarios
  FOR EACH ROW EXECUTE FUNCTION public.comissoes_registrar_troca_de_pix();

CREATE TABLE public.comissoes_regra_papeis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  regra_id UUID NOT NULL REFERENCES public.comissoes_regras (id) ON DELETE CASCADE,
  papel TEXT NOT NULL,
  base TEXT NOT NULL CHECK (base IN ('venda', 'unidade', 'fixo')),
  percentual NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (percentual >= 0),
  valor_fixo_centavos BIGINT CHECK (valor_fixo_centavos IS NULL OR valor_fixo_centavos >= 0),
  pct_antecipacao NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (pct_antecipacao BETWEEN 0 AND 100),
  ordem_antecipacao INTEGER NOT NULL DEFAULT 0,
  beneficiario_id UUID REFERENCES public.comissoes_beneficiarios (id) ON DELETE SET NULL,
  CHECK (base <> 'fixo' OR valor_fixo_centavos IS NOT NULL)
);

-- ── Configurações, ajustes e cadastros do Sienge ───────────────────────────────────────────────────────────────
CREATE TABLE public.comissoes_configuracoes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);

CREATE TABLE public.comissoes_ajustes_beneficiario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  documento TEXT NOT NULL CHECK (documento ~ '^[0-9]{11}$|^[0-9]{14}$'),
  campo TEXT NOT NULL,
  valor TEXT NOT NULL,
  atualizado_por UUID DEFAULT auth.uid(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (documento, campo)
);

CREATE TABLE public.comissoes_sienge_empresas (
  codigo INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  cnpj TEXT,
  tipo TEXT NOT NULL CHECK (tipo IN ('mad', 'spe')),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por TEXT
);
CREATE TABLE public.comissoes_sienge_centros_custo (
  codigo INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  empresa_codigo INTEGER REFERENCES public.comissoes_sienge_empresas (codigo) ON DELETE SET NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por TEXT
);
CREATE TABLE public.comissoes_sienge_empreendimentos (
  empreendimento_chave TEXT PRIMARY KEY,
  empresa_spe INTEGER, building_id INTEGER, department_id INTEGER, resource_item INTEGER, centro_custo_id INTEGER,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por TEXT
);
CREATE TRIGGER comissoes_sienge_empresas_quem BEFORE INSERT OR UPDATE ON public.comissoes_sienge_empresas FOR EACH ROW EXECUTE FUNCTION public.comissoes_marcar_quem_alterou();
CREATE TRIGGER comissoes_sienge_centros_quem BEFORE INSERT OR UPDATE ON public.comissoes_sienge_centros_custo FOR EACH ROW EXECUTE FUNCTION public.comissoes_marcar_quem_alterou();
CREATE TRIGGER comissoes_sienge_empreend_quem BEFORE INSERT OR UPDATE ON public.comissoes_sienge_empreendimentos FOR EACH ROW EXECUTE FUNCTION public.comissoes_marcar_quem_alterou();

-- ── Ordens de serviço ──────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.comissoes_contador_os (ano INTEGER PRIMARY KEY, ultimo INTEGER NOT NULL DEFAULT 0);

CREATE TABLE public.comissoes_ordens_servico (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL CHECK (tipo IN ('comissao', 'premio')),
  venda_chave TEXT NOT NULL,
  -- Número da reserva no CV: o portal do corretor separa previstas (sem OS) de liberadas.
  venda_cv_id TEXT,
  regra_id UUID REFERENCES public.comissoes_regras (id),
  status TEXT NOT NULL DEFAULT 'gerada' CHECK (status IN ('gerada', 'cancelada')),
  pdf_salvo BOOLEAN NOT NULL DEFAULT FALSE,
  pdf_path TEXT,
  snapshot JSONB NOT NULL,
  motivo_cancelamento TEXT,
  criado_por UUID DEFAULT auth.uid(),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelado_por UUID,
  cancelado_em TIMESTAMPTZ,
  CHECK (status <> 'cancelada' OR motivo_cancelamento IS NOT NULL)
);
CREATE UNIQUE INDEX comissoes_os_uma_por_venda ON public.comissoes_ordens_servico (venda_chave, tipo) WHERE status = 'gerada';
CREATE INDEX comissoes_os_criado_em ON public.comissoes_ordens_servico (criado_em DESC);
CREATE INDEX comissoes_os_venda_cv ON public.comissoes_ordens_servico (venda_cv_id);

CREATE OR REPLACE FUNCTION public.comissoes_emitir_os(p_tipo TEXT, p_venda_chave TEXT, p_venda_cv_id TEXT, p_regra_id UUID, p_snapshot JSONB)
RETURNS public.comissoes_ordens_servico LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ano INTEGER := extract(year FROM now() AT TIME ZONE 'America/Sao_Paulo');
  v_seq INTEGER;
  v_os public.comissoes_ordens_servico;
BEGIN
  IF NOT public.has_permission(auth.uid(), 'comissoes.lancar') THEN
    RAISE EXCEPTION 'acesso não autorizado' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.comissoes_contador_os (ano, ultimo) VALUES (v_ano, 1)
  ON CONFLICT (ano) DO UPDATE SET ultimo = public.comissoes_contador_os.ultimo + 1
  RETURNING ultimo INTO v_seq;
  INSERT INTO public.comissoes_ordens_servico (numero, tipo, venda_chave, venda_cv_id, regra_id, snapshot, criado_por)
  VALUES (format('OS-%s-%s', v_ano, lpad(v_seq::TEXT, 5, '0')), p_tipo, p_venda_chave, p_venda_cv_id, p_regra_id, p_snapshot, auth.uid())
  RETURNING * INTO v_os;
  RETURN v_os;
END;
$$;

CREATE OR REPLACE FUNCTION public.comissoes_cancelar_os(p_id UUID, p_motivo TEXT)
RETURNS public.comissoes_ordens_servico LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_os public.comissoes_ordens_servico;
BEGIN
  IF NOT public.has_permission(auth.uid(), 'comissoes.lancar') THEN
    RAISE EXCEPTION 'acesso não autorizado' USING ERRCODE = '42501';
  END IF;
  IF coalesce(trim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'informe o motivo do cancelamento' USING ERRCODE = '22023';
  END IF;
  UPDATE public.comissoes_ordens_servico
     SET status = 'cancelada', motivo_cancelamento = p_motivo, cancelado_por = auth.uid(), cancelado_em = now()
   WHERE id = p_id AND status = 'gerada'
  RETURNING * INTO v_os;
  IF v_os.id IS NULL THEN RAISE EXCEPTION 'OS não encontrada ou já cancelada' USING ERRCODE = 'P0002'; END IF;
  RETURN v_os;
END;
$$;

CREATE OR REPLACE FUNCTION public.comissoes_marcar_pdf_salvo(p_id UUID, p_path TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_permission(auth.uid(), 'comissoes.lancar') THEN
    RAISE EXCEPTION 'acesso não autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.comissoes_ordens_servico SET pdf_salvo = TRUE, pdf_path = p_path WHERE id = p_id;
END;
$$;

-- Salva a regra e os papéis numa transação. SECURITY INVOKER: o RLS (só quem configura grava) continua valendo.
CREATE OR REPLACE FUNCTION public.comissoes_salvar_regra(p_regra JSONB, p_papeis JSONB)
RETURNS UUID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_id UUID := nullif(p_regra ->> 'id', '')::UUID;
BEGIN
  IF NOT public.has_permission(auth.uid(), 'comissoes.configurar') THEN
    RAISE EXCEPTION 'apenas quem configura o módulo pode alterar regras' USING ERRCODE = '42501';
  END IF;
  IF v_id IS NULL THEN
    INSERT INTO public.comissoes_regras (nome, tipo, canal, variante, empreendimento_chave, vigencia_inicio, vigencia_fim, domma_minimo_centavos, ativa)
    VALUES (p_regra ->> 'nome', p_regra ->> 'tipo', p_regra ->> 'canal', nullif(p_regra ->> 'variante', ''), nullif(p_regra ->> 'empreendimento_chave', ''),
            (p_regra ->> 'vigencia_inicio')::DATE, nullif(p_regra ->> 'vigencia_fim', '')::DATE, (p_regra ->> 'domma_minimo_centavos')::BIGINT,
            coalesce((p_regra ->> 'ativa')::BOOLEAN, TRUE))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.comissoes_regras SET
      nome = p_regra ->> 'nome', tipo = p_regra ->> 'tipo', canal = p_regra ->> 'canal',
      variante = nullif(p_regra ->> 'variante', ''), empreendimento_chave = nullif(p_regra ->> 'empreendimento_chave', ''),
      vigencia_inicio = (p_regra ->> 'vigencia_inicio')::DATE, vigencia_fim = nullif(p_regra ->> 'vigencia_fim', '')::DATE,
      domma_minimo_centavos = (p_regra ->> 'domma_minimo_centavos')::BIGINT, ativa = coalesce((p_regra ->> 'ativa')::BOOLEAN, TRUE)
    WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'regra não encontrada' USING ERRCODE = 'P0002'; END IF;
    DELETE FROM public.comissoes_regra_papeis WHERE regra_id = v_id;
  END IF;
  INSERT INTO public.comissoes_regra_papeis (regra_id, papel, base, percentual, valor_fixo_centavos, pct_antecipacao, ordem_antecipacao, beneficiario_id)
  SELECT v_id, x.papel, x.base, coalesce(x.percentual, 0), x.valor_fixo_centavos, coalesce(x.pct_antecipacao, 0), coalesce(x.ordem_antecipacao, 0), x.beneficiario_id
  FROM jsonb_to_recordset(coalesce(p_papeis, '[]'::JSONB)) AS x (
    papel TEXT, base TEXT, percentual NUMERIC, valor_fixo_centavos BIGINT, pct_antecipacao NUMERIC, ordem_antecipacao INTEGER, beneficiario_id UUID
  );
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.comissoes_emitir_os(TEXT, TEXT, TEXT, UUID, JSONB) FROM public, anon;
REVOKE ALL ON FUNCTION public.comissoes_cancelar_os(UUID, TEXT) FROM public, anon;
REVOKE ALL ON FUNCTION public.comissoes_marcar_pdf_salvo(UUID, TEXT) FROM public, anon;
REVOKE ALL ON FUNCTION public.comissoes_salvar_regra(JSONB, JSONB) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.comissoes_emitir_os(TEXT, TEXT, TEXT, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.comissoes_cancelar_os(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.comissoes_marcar_pdf_salvo(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.comissoes_salvar_regra(JSONB, JSONB) TO authenticated;
REVOKE ALL ON FUNCTION public.comissoes_registrar_troca_de_pix() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.comissoes_marcar_quem_alterou() FROM public, anon, authenticated;

-- ── RLS ────────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.comissoes_regras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_regra_papeis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_beneficiarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_beneficiarios_pix_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_configuracoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_ajustes_beneficiario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_sienge_empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_sienge_centros_custo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_sienge_empreendimentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_contador_os ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comissoes_ordens_servico ENABLE ROW LEVEL SECURITY;

CREATE POLICY "comissoes_regras_ler" ON public.comissoes_regras FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_regras_gravar" ON public.comissoes_regras FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));
CREATE POLICY "comissoes_regra_papeis_ler" ON public.comissoes_regra_papeis FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_regra_papeis_gravar" ON public.comissoes_regra_papeis FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));

CREATE POLICY "comissoes_beneficiarios_ler" ON public.comissoes_beneficiarios FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_beneficiarios_inserir" ON public.comissoes_beneficiarios FOR INSERT TO authenticated
  WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));
CREATE POLICY "comissoes_beneficiarios_alterar" ON public.comissoes_beneficiarios FOR UPDATE TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));
CREATE POLICY "comissoes_pix_historico_ler" ON public.comissoes_beneficiarios_pix_historico FOR SELECT TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));

CREATE POLICY "comissoes_configuracoes_ler" ON public.comissoes_configuracoes FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_configuracoes_gravar" ON public.comissoes_configuracoes FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));
-- Estado do envio, do anexo e do pagamento: quem envia grava (e nunca apaga a trava de envio de um título).
CREATE POLICY "comissoes_configuracoes_envio_inserir" ON public.comissoes_configuracoes FOR INSERT TO authenticated
  WITH CHECK (chave ~ '^(sienge_titulo_|sienge_os_|sienge_anexo_|comissoes_pagamento_)' AND (SELECT has_permission(auth.uid(), 'comissoes.enviar')));
CREATE POLICY "comissoes_configuracoes_envio_alterar" ON public.comissoes_configuracoes FOR UPDATE TO authenticated
  USING (chave ~ '^(sienge_os_|sienge_anexo_|comissoes_pagamento_)' AND (SELECT has_permission(auth.uid(), 'comissoes.enviar')))
  WITH CHECK (chave ~ '^(sienge_os_|sienge_anexo_|comissoes_pagamento_)' AND (SELECT has_permission(auth.uid(), 'comissoes.enviar')));

CREATE POLICY "comissoes_ajustes_todos" ON public.comissoes_ajustes_beneficiario FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.lancar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.lancar')));

CREATE POLICY "comissoes_sienge_empresas_ler" ON public.comissoes_sienge_empresas FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_sienge_empresas_gravar" ON public.comissoes_sienge_empresas FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));
CREATE POLICY "comissoes_sienge_centros_ler" ON public.comissoes_sienge_centros_custo FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_sienge_centros_gravar" ON public.comissoes_sienge_centros_custo FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));
CREATE POLICY "comissoes_sienge_empreend_ler" ON public.comissoes_sienge_empreendimentos FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_sienge_empreend_gravar" ON public.comissoes_sienge_empreendimentos FOR ALL TO authenticated
  USING ((SELECT has_permission(auth.uid(), 'comissoes.configurar'))) WITH CHECK ((SELECT has_permission(auth.uid(), 'comissoes.configurar')));

-- OS: leitura direta pela gestão; escrita só pelas funções acima. contador_os: sem policy (só as funções).
CREATE POLICY "comissoes_os_ler" ON public.comissoes_ordens_servico FOR SELECT TO authenticated USING ((SELECT public.comissoes_pode_ler()));

-- ── PDFs das OS ────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public) VALUES ('comissoes-os-pdfs', 'comissoes-os-pdfs', FALSE) ON CONFLICT (id) DO NOTHING;
CREATE POLICY "comissoes_os_pdfs_ler" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'comissoes-os-pdfs' AND (SELECT public.comissoes_pode_ler()));
CREATE POLICY "comissoes_os_pdfs_enviar" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'comissoes-os-pdfs' AND (SELECT has_permission(auth.uid(), 'comissoes.lancar')));

NOTIFY pgrst, 'reload schema';
COMMIT;
