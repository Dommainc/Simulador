import { describe, expect, it } from "vitest";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { pessoaExemplo } from "@/lib/comissoes/os/exemplo";
import { montarEnvio } from "../montarEnvio";
import type { CodigosSienge, EntradaEnvio } from "../tipos";

const codigosCompletos: CodigosSienge = {
  empresaMAD: 10,
  empresaSPE: 20,
  documentoNF: "NF",
  indexadorReal: 1,
  planoComissao: "2010101",
  empreendimento: { buildingId: 5, departmentId: 6, resourceItem: 7, centroCustoId: 8 },
  credores: { "11111111111": 101, "22222222222": 102 },
};

function dados(canal: "imob" | "house"): DadosOS {
  return {
    tipo: "comissao",
    venda: {
      canal,
      empreendimentoChave: "liv-primavera",
      dataVenda: "2026-10-01",
      empreendimento: { valor: "Liv Primavera", origem: "cv" },
      bloco: { valor: "Bloco 01", origem: "cv" },
      unidade: { valor: "305", origem: "cv" },
      valorVendaCentavos: { valor: 35200000, origem: "cv" },
    },
    principal: { papel: canal === "imob" ? "imobiliaria" : "corretor", rotulo: "Principal", valorCentavos: 1000000, valorRegraCentavos: 1000000 },
    principalPessoa: pessoaExemplo("Principal Exemplo", "111.111.111-11"),
    beneficiarios: [
      { ...pessoaExemplo("Gerente Exemplo", "222.222.222-22"), papel: "gerente", rotulo: "Gerente", tipoValor: "Comissão", valorCentavos: 250000, valorRegraCentavos: 250000 },
      { ...pessoaExemplo("Sem valor", "333.333.333-33"), papel: "viabilizador", rotulo: "Viabilizador", tipoValor: "Comissão", valorCentavos: 0, valorRegraCentavos: 0 },
    ],
  } as unknown as DadosOS;
}

const entrada = (canal: "imob" | "house", codigos: CodigosSienge = codigosCompletos, extra: Partial<EntradaEnvio> = {}): EntradaEnvio => ({
  dados: dados(canal),
  numeroOS: "OS-2026-00001",
  reservaCv: "1070",
  codigos,
  primeiroVencimento: "2026-12-10",
  parcelas: 1,
  hoje: "2026-11-19",
  ...extra,
});

describe("montarEnvio: canal imob", () => {
  it("monta um título avulso por beneficiário, pago pela SPE do empreendimento", () => {
    const envios = montarEnvio(entrada("imob"));
    expect(envios.length).toBeGreaterThan(0);
    for (const e of envios) {
      expect(e.rota).toBe("titulo");
      expect(e.caminho).toBe("/bills");
      expect(e.empresaPagadora).toEqual({ tipo: "SPE", codigo: 20 });
      expect((e.payload as any).debtorId).toBe(20);
    }
  });

  it("o centro de custo é o da SPE (Receitas / Comissões), não o da MAD", () => {
    const codigos = { ...codigosCompletos, empreendimento: { ...codigosCompletos.empreendimento, centroCustoId: 99 } };
    const p = montarEnvio(entrada("imob", codigos))[0].payload as any;
    expect(p.budgetCategories[0].costCenterId).toBe(99);
  });

  it("falta da SPE vira pendência, não erro", () => {
    const e = montarEnvio(entrada("imob", { ...codigosCompletos, empresaSPE: null }))[0];
    expect(e.pendencias.map((p) => p.codigo)).toContain("empresa-spe");
  });
});

describe("montarEnvio: canal house", () => {
  it("monta um título avulso por beneficiário, pago pela MAD", () => {
    const envios = montarEnvio(entrada("house"));
    expect(envios).toHaveLength(2);
    for (const e of envios) {
      expect(e.rota).toBe("titulo");
      expect(e.caminho).toBe("/bills");
      expect(e.empresaPagadora).toEqual({ tipo: "MAD", codigo: 10 });
      expect(e.chaveBuscaContrato).toBeUndefined();
      expect(e.pendencias).toEqual([]);
    }
  });

  it("preenche o título com NF, Real, plano financeiro e centro de custo", () => {
    const p = montarEnvio(entrada("house"))[1].payload as any;
    expect(p).toMatchObject({
      debtorId: 10,
      creditorId: 102,
      documentIdentificationId: "NF",
      indexId: 1,
      issueDate: "2026-11-19",
      baseDate: "2026-10-01",
      billDate: "2026-10-01",
      dueDate: "2026-12-10",
      installmentsNumber: 1,
      totalInvoiceAmount: 2500,
      discount: 0,
      budgetCategories: [{ costCenterId: 8, paymentCategoriesId: "2010101", percentage: 100 }],
    });
    expect(p.notes).toContain("OS-2026-00001");
    expect(p.notes).toContain("1070");
  });

  it("PRC e NF já nascem com a apropriação de obra, na obra de mesmo código do centro de custo", () => {
    for (const tipoTitulo of ["prc", "nf"] as const) {
      const p = montarEnvio(entrada("house", { ...codigosCompletos, documentoPRC: "PRC" }, { tipoTitulo }))[0].payload as any;
      expect(p.buildingsCost).toEqual([{ buildingId: 8, buildingUnitId: 1, costEstimationSheetId: "01.000.000.001", percentage: 100 }]);
    }
  });

  it("no canal imob a apropriação de obra continua com o financeiro", () => {
    expect((montarEnvio(entrada("imob"))[0].payload as any).buildingsCost).toBeUndefined();
  });

  it("o número do documento é estável e único por OS, papel e pessoa", () => {
    const a = montarEnvio(entrada("house"));
    const b = montarEnvio(entrada("house"));
    const num = (x: typeof a) => x.map((e) => (e.payload as any).documentNumber);
    expect(num(a)).toEqual(num(b));
    expect(new Set(num(a)).size).toBe(2);
    expect(num(a)[0]).toBe("OS2026-00001-101");
    expect(num(a).every((n: string) => n.length <= 20)).toBe(true);
  });

  it("papéis repetidos da mesma pessoa não repetem o número do documento", () => {
    const d = dados("house");
    d.beneficiarios.push({ ...d.beneficiarios[0] });
    const nums = montarEnvio({ ...entrada("house"), dados: d }).map((e) => (e.payload as any).documentNumber);
    expect(new Set(nums).size).toBe(nums.length);
  });

  it("falta de MAD, NF, plano ou centro de custo vira pendência", () => {
    const e = montarEnvio(entrada("house", { credores: codigosCompletos.credores }))[0];
    expect(e.pendencias.map((p) => p.codigo)).toEqual(expect.arrayContaining(["empresa-mad", "documento-nf", "indexador-real", "plano-comissao", "centro-custo"]));
  });
});

describe("montarEnvio: vencimento e parcelas", () => {
  it("vencimento inválido e parcelas fora de 1 a 200 viram pendência", () => {
    const e = montarEnvio(entrada("imob", codigosCompletos, { primeiroVencimento: "", parcelas: 0 }))[0];
    const codigos = e.pendencias.map((p) => p.codigo);
    expect(codigos).toContain("vencimento");
    expect(codigos).toContain("parcelas");
  });


  it("beneficiário sem CPF/CNPJ não tem como ser achado no Sienge", () => {
    const d = dados("house");
    d.beneficiarios[0].documento = { valor: "", origem: "manual" };
    const envios = montarEnvio({ ...entrada("house"), dados: d });
    expect(envios[1].pendencias.map((p) => p.codigo)).toContain("credor");
  });
});

describe("montarEnvio: PRC e NF", () => {
  const comPRC: CodigosSienge = { ...codigosCompletos, documentoPRC: "PRC" };

  it("PRC usa o documento PRC e o número com prefixo PRC", () => {
    const [primeiro] = montarEnvio(entrada("house", comPRC, { tipoTitulo: "prc" }));
    expect((primeiro.payload as any).documentIdentificationId).toBe("PRC");
    expect((primeiro.payload as any).documentNumber).toBe("PRC2026-00001-101");
    expect(primeiro.pendencias).toEqual([]);
  });

  it("sem tipo, continua NF: documento NF e número OS (o que já foi enviado não muda)", () => {
    const [primeiro] = montarEnvio(entrada("house", comPRC));
    expect((primeiro.payload as any).documentIdentificationId).toBe("NF");
    expect((primeiro.payload as any).documentNumber).toBe("OS2026-00001-101");
  });

  it("falta do documento PRC é pendência só da PRC", () => {
    const prc = montarEnvio(entrada("house", codigosCompletos, { tipoTitulo: "prc" }))[0];
    expect(prc.pendencias.map((p) => p.codigo)).toContain("documento-prc");
    expect(prc.pendencias.map((p) => p.codigo)).not.toContain("documento-nf");
    const nf = montarEnvio(entrada("house", codigosCompletos, { tipoTitulo: "nf" }))[0];
    expect(nf.pendencias.map((p) => p.codigo)).not.toContain("documento-prc");
  });

  it("a PRC segue a mesma empresa pagadora da NF: House → MAD, IMOB → SPE", () => {
    expect(montarEnvio(entrada("house", comPRC, { tipoTitulo: "prc" }))[0].empresaPagadora).toEqual({ tipo: "MAD", codigo: 10 });
    expect(montarEnvio(entrada("imob", comPRC, { tipoTitulo: "prc" }))[0].empresaPagadora).toEqual({ tipo: "SPE", codigo: 20 });
  });

  it("as observações trazem a forma de pagamento (Pix) e o titular", () => {
    const d = dados("house");
    d.principalPessoa.pix = { valor: "principal@exemplo.com", origem: "manual" };
    d.principalPessoa.titular = { valor: "Principal Exemplo", origem: "manual" };
    const [primeiro] = montarEnvio({ ...entrada("house", comPRC, { tipoTitulo: "prc" }), dados: d });
    const notes = (primeiro.payload as any).notes as string;
    expect(notes).toContain("Pix: principal@exemplo.com");
    expect(notes).toContain("Titular: Principal Exemplo");
    expect(notes.length).toBeLessThanOrEqual(500);
  });

  it("as observações da PRC trazem cliente, empreendimento, bloco, unidade e dados bancários do corretor", () => {
    const d = dados("house");
    d.venda.cliente = { valor: "Cliente Teste", origem: "manual" };
    d.principalPessoa.banco = { valor: "Itaú", origem: "manual" };
    d.principalPessoa.agencia = { valor: "0001", origem: "manual" };
    d.principalPessoa.conta = { valor: "12345-6", origem: "manual" };
    const [primeiro] = montarEnvio({ ...entrada("house", comPRC, { tipoTitulo: "prc" }), dados: d });
    const notes = (primeiro.payload as any).notes as string;
    expect(notes).toContain("Cliente: Cliente Teste");
    expect(notes).toContain("Empreendimento: " + d.venda.empreendimento.valor);
    expect(notes).toContain("Unidade " + d.venda.unidade.valor);
    expect(notes).toContain("Banco Itaú Ag 0001 Conta 12345-6");
  });

  it("número de documento acima de 20 caracteres vira pendência, em vez de ir ao Sienge e ser recusado", () => {
    const longo: CodigosSienge = { ...comPRC, credores: { "11111111111": 1234567, "22222222222": 102 } };
    const [primeiro, segundo] = montarEnvio(entrada("house", longo, { tipoTitulo: "prc" }));
    expect(primeiro.pendencias.map((p) => p.codigo)).toContain("documento-numero");
    expect(segundo.pendencias.map((p) => p.codigo)).not.toContain("documento-numero");
  });
});
