import { describe, expect, it } from "vitest";
import { comPadroes, descreverEnvioCV, ENVIO_CV_PADRAO, envioCVDe, FIXOS_PADRAO, fixosDe, PARAMETROS, TODAS_AS_DEFINICOES, validarParametro } from "../definicoes";

describe("parâmetros de configuração", () => {
  it("as chaves são únicas e todo padrão é válido", () => {
    const chaves = TODAS_AS_DEFINICOES.map((d) => d.chave);
    expect(new Set(chaves).size).toBe(chaves.length);
    for (const d of TODAS_AS_DEFINICOES) expect(validarParametro(d, d.padrao), d.chave).toBeNull();
  });

  it("sem nada salvo, o envio ao CV mantém o formato anterior, mas sem ERP", () => {
    expect(ENVIO_CV_PADRAO).toEqual({
      tipoValor: "V",
      comissaoPagamentoTipo: "VGV",
      comissaoJuros: false,
      paraPagamento: "DU",
      enviarPagadoria: false,
      formaPagamento: "PI12",
      pagoPelaCondicaoReserva: true,
      contrato: true,
      idindexadorSiengeComissao: 1,
      enviarErp: false,
    });
  });

  it("os valores salvos mandam; vazio volta ao padrão", () => {
    const e = envioCVDe({ cv_enviar_erp: "sim", cv_forma_pagamento: " TED ", cv_indexador: "", cv_juros: "sim" });
    expect(e.enviarErp).toBe(true);
    expect(e.formaPagamento).toBe("TED");
    expect(e.idindexadorSiengeComissao).toBe(1);
    expect(e.comissaoJuros).toBe(true);
    expect(comPadroes("sienge", {})).toEqual({ sienge_pagadora_imob: "spe", sienge_pagadora_house: "mad", sienge_envio_automatico: "nao", sienge_dia_pagamento: "10", sienge_robo_substituicao: "desligado" });
  });

  it("os valores fixos têm os padrões atuais e aceitam troca", () => {
    expect(FIXOS_PADRAO).toEqual({
      valorCoordenadorCentavos: 20000,
      valorGerenteTreinamentoCentavos: 30000,
      diretorHouse: { para: "UA", quem: "137" },
      diretorVendas: { para: "UA", quem: "44" },
      gerenteTreinamento: { para: "UA", quem: "165" },
      diretorHousePct: 0.55,
      diretorVendasPct: 0.3,
      coordenadorImob: { para: "UA", quem: "2584", pct: 0.15 },
    });
    expect(fixosDe({ fixo_valor_coordenador: "25000", fixo_diretor_vendas_quem: "99" })).toMatchObject({ valorCoordenadorCentavos: 25000, diretorVendas: { para: "UA", quem: "99" } });
  });

  it("valida cada tipo de campo", () => {
    const def = (chave: string) => TODAS_AS_DEFINICOES.find((d) => d.chave === chave)!;
    expect(validarParametro(def("cv_indexador"), "0")).toMatch(/maior que zero/);
    expect(validarParametro(def("cv_indexador"), "abc")).toMatch(/inteiro/);
    expect(validarParametro(def("cv_forma_pagamento"), "")).toMatch(/Preencha/);
    expect(validarParametro(def("cv_forma_pagamento"), "PI 12")).toMatch(/sem espaços/);
    expect(validarParametro(def("cv_enviar_erp"), "talvez")).toMatch(/Sim ou Não/);
    expect(validarParametro(def("sienge_pagadora_imob"), "xyz")).toMatch(/opções/);
    expect(validarParametro(def("fixo_valor_coordenador"), "-5")).toMatch(/válido/);
    expect(validarParametro(def("fixo_diretor_house_pct"), "0,55")).toBeNull();
    expect(validarParametro(def("fixo_diretor_house_pct"), "0")).toMatch(/percentual/);
    expect(validarParametro(def("fixo_diretor_house_pct"), "abc")).toMatch(/percentual/);
    expect(fixosDe({ fixo_diretor_house_pct: "0,6" }).diretorHousePct).toBe(0.6);
  });

  it("descreve o formato enviado ao CV", () => {
    expect(descreverEnvioCV(ENVIO_CV_PADRAO)).toContain("Enviar ao ERP: Não");
    expect(descreverEnvioCV(envioCVDe({ cv_enviar_erp: "sim" }))).toContain("Enviar ao ERP: Sim");
    expect(PARAMETROS.cv.length).toBe(10);
  });
});
