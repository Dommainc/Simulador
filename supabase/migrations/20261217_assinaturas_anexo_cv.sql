-- Intenção assinada anexada no pré-cadastro do CV: quando foi, em qual pré-cadastro e, se
-- falhou, por quê. `cv_reservado_em` impede dois envios ao mesmo tempo. Só a chave de serviço
-- grava (a tabela já não tem política de escrita para o navegador).

ALTER TABLE public.assinaturas_simulacao
  ADD COLUMN IF NOT EXISTS cv_precadastro_id TEXT,
  ADD COLUMN IF NOT EXISTS cv_reservado_em   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cv_enviado_em     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cv_erro           TEXT;
