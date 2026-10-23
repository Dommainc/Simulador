-- Dados para pagamento por PIX em cada empreendimento.
--
-- Cada empreendimento recebe em uma SPE própria, e a chave PIX é o CNPJ dela.
-- Os três campos novos aparecem no card "Dados do Imóvel" do PDF da simulação e
-- são editados em Admin > Empreendimentos, sob a mesma policy de escrita que a
-- tabela já tem. Nada além de `empreendimentos` é tocado.
--
-- As 7 SPEs atuais são preenchidas pelo nome do empreendimento. Nome que bater
-- com mais de um empreendimento (ou com nenhum) fica de fora e é avisado; o
-- admin completa pela tela. Campo já preenchido nunca é sobrescrito.

BEGIN;

-- ════════════════════════════════════════════════════════════════════════
-- 1. Colunas
-- ════════════════════════════════════════════════════════════════════════
ALTER TABLE public.empreendimentos
  ADD COLUMN IF NOT EXISTS spe_nome  text,
  ADD COLUMN IF NOT EXISTS pix_cnpj  text,
  ADD COLUMN IF NOT EXISTS pix_banco text;

COMMENT ON COLUMN public.empreendimentos.spe_nome  IS 'Favorecido do PIX: razão social da SPE do empreendimento.';
COMMENT ON COLUMN public.empreendimentos.pix_cnpj  IS 'Chave PIX: CNPJ da SPE, formatado (00.000.000/0000-00).';
COMMENT ON COLUMN public.empreendimentos.pix_banco IS 'Banco da conta que recebe o PIX.';

-- ════════════════════════════════════════════════════════════════════════
-- 2. Carga das SPEs atuais
-- ════════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  r record;
  achados integer;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('reserva equitativa',      'SPE Reserva Equitativa Ltda.',                      '38.659.633/0001-89', 'Itaú'),
      ('\munic\M',                'SPE Unic Primavera',                                '41.916.228/0001-03', 'Itaú'),
      ('\mliv\M',                 'SPE Liv Primavera',                                 '48.519.392/0001-26', 'Itaú'),
      ('\mseleto\M',              'SPE Primavera 2 Ltda.',                             '51.717.702/0001-21', 'Itaú'),
      ('s[ãa]o gon[çc]alo',       'SPE São Gonçalo',                                   '59.411.136/0001-37', 'Itaú'),
      ('\mcaxias\M',              'PRIME CAXIAS - AÇU EMPREENDIMENTOS',                '30.109.326/0001-12', 'Itaú'),
      ('inha[úu]ma',              'DOMMA INHAUMA EMPREENDIMENTO IMOBILIARIO SPE LTDA', '55.421.070/0001-05', 'Bradesco')
    ) AS t(padrao, spe, cnpj, banco)
  LOOP
    SELECT count(*) INTO achados FROM public.empreendimentos WHERE name ~* r.padrao;

    IF achados = 1 THEN
      UPDATE public.empreendimentos
         SET spe_nome  = COALESCE(spe_nome,  r.spe),
             pix_cnpj  = COALESCE(pix_cnpj,  r.cnpj),
             pix_banco = COALESCE(pix_banco, r.banco)
       WHERE name ~* r.padrao;
    ELSE
      RAISE NOTICE 'PIX de "%" não aplicado: % empreendimento(s) com nome compatível. Preencha pela tela.', r.spe, achados;
    END IF;
  END LOOP;
END $$;

COMMIT;

-- ════════════════════════════════════════════════════════════════════════
-- 3. Conferência: como ficou cada empreendimento
-- ════════════════════════════════════════════════════════════════════════
SELECT name AS empreendimento, spe_nome, pix_cnpj, pix_banco
FROM public.empreendimentos
ORDER BY (pix_cnpj IS NULL) DESC, name;
