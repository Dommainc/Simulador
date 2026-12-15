import { describe, expect, it } from "vitest";
import { entradaExemplo, pessoaExemplo } from "@/lib/comissoes/os/exemplo";
import { montarDadosOS } from "@/lib/comissoes/os/montar";
import type { Pessoa } from "@/lib/comissoes/os/tipos";
import {
  compararComCV,
  lerComissoesDaResposta,
  linhasParaCV,
  PADRAO_CV,
  payloadDaLinha,
  resultadoDaCriacao,
  ROTULO_PARA,
  type ComissaoNoCV,
} from "../comissoes-cv";

const doCV = (p: Pessoa, para: string, quem: string): Pessoa => ({ ...p, cv: { para, quem } });
const linhaIR = { ativo: "S", para: "IR", quem: 77, idimobiliaria: 77, idcorretor: 341 };

function osDoCV() {
  const e = entradaExemplo();
  return montarDadosOS({
    ...e,
    pessoas: {
      viabilizador: [doCV(e.pessoas.viabilizador[0], "UA", "7")],
      gerenciaDomma: [doCV(e.pessoas.gerenciaDomma[0], "UA", "153")],
      // um coordenador do CV e outro digitado à mão
      coordenador: [doCV(e.pessoas.coordenador[0], "CP", "14"), e.pessoas.coordenador[1]],
      diretor: e.pessoas.diretor,
    },
  });
}

describe("linhasParaCV", () => {
  it("manda o valor da REGRA para cada pessoa identificada no CV, com o código dela", () => {
    const os = osDoCV();
    const { linhas } = linhasParaCV(os, [linhaIR] as never);
    expect(linhas.map((l) => `${l.para}|${l.quem}`)).toEqual(["IR|77", "UA|7", "UA|153", "CP|14"]);
    const principal = linhas.find((l) => l.para === "IR")!;
    expect(principal.valorCentavos).toBe(os.principal.valorRegraCentavos);
    const gerente = linhas.find((l) => l.quem === "153")!;
    expect(gerente.valorCentavos).toBe(os.beneficiarios.find((b) => b.papel === "gerenciaDomma")!.valorRegraCentavos);
  });

  it("manda o valor que a pessoa alterou à mão, no lugar do valor da regra", () => {
    const e = entradaExemplo();
    const os = montarDadosOS({
      ...e,
      pessoas: {
        viabilizador: [doCV(e.pessoas.viabilizador[0], "UA", "7")],
        gerenciaDomma: [doCV(e.pessoas.gerenciaDomma[0], "UA", "153")],
      },
      valoresEditados: { "gerenciaDomma:0": 300000, "imobiliaria:0": 1000000 },
    });
    const { linhas } = linhasParaCV(os, [linhaIR] as never);
    expect(linhas.find((l) => l.quem === "153")!.valorCentavos).toBe(300000);
    expect(linhas.find((l) => l.para === "IR")!.valorCentavos).toBe(1000000);
    // quem não foi editado segue a regra
    expect(linhas.find((l) => l.quem === "7")!.valorCentavos).toBe(os.beneficiarios.find((b) => b.papel === "viabilizador")!.valorRegraCentavos);
  });

  it("quem foi digitado à mão ou não tem código no CV vai para a lista dos que não dá para enviar", () => {
    const { semId } = linhasParaCV(osDoCV(), [linhaIR] as never);
    expect(semId.map((s) => s.nome).sort()).toEqual(["Coordenador Dois", "Diretor Exemplo"].sort());
    expect(semId.every((s) => s.motivo.length > 0)).toBe(true);
  });

  it("sem linha da imobiliária no CV, o destinatário principal fica sem código (não chuta)", () => {
    const { linhas, semId } = linhasParaCV(osDoCV(), []);
    expect(linhas.some((l) => l.para === "IR")).toBe(false);
    expect(semId.some((s) => s.papel === "imobiliaria")).toBe(true);
  });

  it("usa o id da imobiliária das linhas de comissão quando não há linha IR", () => {
    const { linhas } = linhasParaCV(osDoCV(), [{ ativo: "S", para: "CR", quem: 341, idimobiliaria: 77, idcorretor: 341 }] as never);
    expect(linhas.find((l) => l.para === "IR")?.quem).toBe("77");
  });
});

describe("compararComCV", () => {
  const noCv = (para: string, quem: string, valorCentavos: number): ComissaoNoCV => ({ id: 1, para, quem, valorCentavos, descricao: "", formaPagamento: "" });
  const linhas = [
    { papel: "a", rotulo: "A", nome: "A", para: "UA", quem: "1", valorCentavos: 100000 },
    { papel: "b", rotulo: "B", nome: "B", para: "UA", quem: "2", valorCentavos: 50000 },
    { papel: "c", rotulo: "C", nome: "C", para: "CP", quem: "3", valorCentavos: 20000 },
  ];

  it("marca nova, igual (até 1 centavo de diferença) e diferente", () => {
    const r = compararComCV(linhas, [noCv("UA", "1", 100001), noCv("UA", "2", 40000)]);
    expect(r.map((x) => x.situacao)).toEqual(["igual", "diferente", "nova"]);
  });

  it("duas linhas da mesma pessoa no CV somam antes de comparar", () => {
    const r = compararComCV([linhas[0]], [noCv("UA", "1", 60000), noCv("UA", "1", 40000)]);
    expect(r[0].situacao).toBe("igual");
  });

  it("a mesma pessoa em outro `para` não conta como a mesma linha", () => {
    expect(compararComCV([linhas[0]], [noCv("CP", "1", 100000)])[0].situacao).toBe("nova");
  });
});

describe("payloadDaLinha", () => {
  const linha = { papel: "corretor", rotulo: "Corretor", nome: "X", para: "CR", quem: "341", valorCentavos: 496802 };
  const op = { tipo: "comissao" as const, descricao: "Domma Pay" };

  it("monta o corpo da API v3 com os valores fixos do CV da Domma e o valor em reais", () => {
    expect(payloadDaLinha(linha, op)).toEqual({
      comissaoTipo: "C", // Tipo: Comissão
      tipoValor: "V", // Tipo de valor: Valor
      comissaoPagamentoTipo: "VGV", // Pagamento de comissão por: Valor do contrato
      comissaoJuros: false, // Calcular com juros: Não
      para: "CR",
      quem: "341",
      paraPagamento: "DU",
      valor: 4968.02,
      enviarPagadoria: false, // Enviar para pagadoria: sempre Não
      formaPagamento: "PI12", // Forma de pagamento: Pix
      pagoPelaCondicaoReserva: true, // Comissão paga pela condição da reserva: Sim
      contrato: true, // Retirar do subtotal: Sim
      idindexadorSiengeComissao: 1, // Indexador da comissão (Sienge): Real
      enviarErp: false, // Enviar ao ERP: Não (os títulos vão ao Sienge pelo Domma Pay)
      descricao: "Domma Pay",
    });
  });

  it("usa os parâmetros configurados em vez dos padrões", () => {
    const configurado = { ...PADRAO_CV, formaPagamento: "TED", enviarErp: true, idindexadorSiengeComissao: 3, contrato: false };
    expect(payloadDaLinha(linha, op, configurado)).toMatchObject({ formaPagamento: "TED", enviarErp: true, idindexadorSiengeComissao: 3, contrato: false, para: "CR", quem: "341", valor: 4968.02 });
  });

  it("a pagadoria é sempre Não, qualquer que seja a linha", () => {
    for (const para of ["UA", "CP", "IR", "CC"]) expect(payloadDaLinha({ ...linha, para }, op).enviarPagadoria).toBe(false);
  });

  it("os valores de `para` têm o mesmo nome do formulário do CV", () => {
    expect(ROTULO_PARA).toMatchObject({
      CP: "Coordenador do Produto",
      CC: "Corretor",
      CR: "Corretor (Reserva)",
      GC: "Gestor do Corretor",
      IC: "Imobiliária",
      CO: "Imobiliária (Coordenação)",
      IR: "Imobiliária (Reserva)",
      UA: "Usuário Administrativo",
      UI: "Usuário Imobiliária",
    });
  });

  it("OS de prêmio vira comissaoTipo P", () => {
    expect(payloadDaLinha(linha, { ...op, tipo: "premio" }).comissaoTipo).toBe("P");
  });
});

describe("leitura e resposta do CV", () => {
  it("lê as comissões da reserva no formato real da API v3 (reserva 1242)", () => {
    const resposta = {
      status: 200,
      comissoes: {
        status: "success",
        data: [{ id: 14564, valor: 1, para: "CR", quem: 341, descricao: null, formaPagamento: "PI12", comissaoTipo: "C" }],
      },
    };
    expect(lerComissoesDaResposta(resposta)).toEqual([{ id: 14564, para: "CR", quem: "341", valorCentavos: 100, descricao: "", formaPagamento: "PI12" }]);
    expect(lerComissoesDaResposta({ comissoes: { data: "x" } })).toEqual([]);
    expect(lerComissoesDaResposta(null)).toEqual([]);
  });

  it("interpreta sucesso, 403 (sem permissão), 409 (duplicada) e outros erros", () => {
    expect(resultadoDaCriacao({ status: 201, resposta: { data: { id: 99 } } })).toMatchObject({ ok: true, id: 99 });
    expect(resultadoDaCriacao({ status: 403, resposta: { message: "Requisição não permitida." } })).toMatchObject({ ok: false, status: 403 });
    expect(resultadoDaCriacao({ status: 403, resposta: {} }).mensagem).toMatch(/permissão/);
    expect(resultadoDaCriacao({ status: 409, resposta: { message: "Já existe." } })).toMatchObject({ ok: false, mensagem: "Já existe." });
    expect(resultadoDaCriacao({ status: 400, resposta: { message: "Reserva não encontrada." } })).toMatchObject({ ok: false, mensagem: "Reserva não encontrada." });
    expect(resultadoDaCriacao(null)).toMatchObject({ ok: false, status: 0 });
  });
});

describe("pessoa de exemplo", () => {
  it("pessoaExemplo não traz código do CV por padrão", () => {
    expect(pessoaExemplo("X", "1").cv).toBeUndefined();
  });
});

describe("valor decimal no CV", () => {
  it("valor inteiro em reais vai com duas casas decimais (o CV recusa inteiro)", () => {
    const l = { papel: "diretorVendas", rotulo: "Diretor", nome: "Y", para: "UA", quem: "44", valorCentavos: 64800 };
    expect(payloadDaLinha(l, { tipo: "comissao", descricao: "x" }).valor).toBe("648.00");
    const l2 = { ...l, valorCentavos: 118801 };
    expect(payloadDaLinha(l2, { tipo: "comissao", descricao: "x" }).valor).toBe(1188.01);
  });
});
