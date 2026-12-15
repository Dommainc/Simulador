import { describe, expect, it } from "vitest";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import { apenasDigitos, documentoValido, rotuloCurto, vendaChave } from "../chave";
import { cv, entradaExemplo as entrada, REGRA_EXEMPLO as regraLiv } from "../exemplo";
import { montarDadosOS, papelPrincipalDaRegra, pessoaVazia } from "../montar";

const pessoaCV = (nome: string) => ({ ...pessoaVazia(), nome: cv(nome) });
import { listarPendencias } from "../pendencias";

describe("chave da venda", () => {
  it("é estável para variações de digitação", () => {
    const k = vendaChave("Liv Primavera", "Bloco 01", "305");
    expect(k).toBe("liv-primavera|1|305");
    expect(vendaChave("  LIV  primavera ", "bl 1", "Unidade 305")).toBe(k);
    expect(vendaChave("Lív Primavéra", "01", "305")).toBe(k);
  });

  it("rótulo curto de bloco e unidade não repete o prefixo", () => {
    expect(rotuloCurto("Bl", "01")).toBe("Bl 01");
    expect(rotuloCurto("Bl", "Bloco 01")).toBe("Bloco 01");
    expect(rotuloCurto("Un", "305")).toBe("Un 305");
    expect(rotuloCurto("Un", "Apto 305")).toBe("Apto 305");
  });

  it("valida CPF/CNPJ pelo tamanho", () => {
    expect(apenasDigitos("056.257.567-75")).toBe("05625756775");
    expect(documentoValido("056.257.567-75")).toBe(true);
    expect(documentoValido("48.519.392/0001-26")).toBe(true);
    expect(documentoValido("123")).toBe(false);
  });
});

describe("montarDadosOS", () => {
  const os = montarDadosOS(entrada());

  it("calcula o valor principal da imobiliária como no modelo", () => {
    expect(os.principal).toEqual({ papel: "imobiliaria", rotulo: "Imobiliária", valorCentavos: 1478400, valorRegraCentavos: 1478400 });
    expect(os.titulo).toBe("Liberação de Comissão");
    expect(os.vendaChave).toBe("liv-primavera|1|305");
  });

  it("gera um bloco por pessoa, com o valor do papel", () => {
    expect(os.beneficiarios.map((b) => [b.papel, b.nome.valor, b.valorCentavos, b.tipoValor])).toEqual([
      ["viabilizador", "Viabilizador Exemplo", 176000, "Comissão"],
      ["gerenciaDomma", "Gerente Exemplo", 211200, "Bonificação"],
      ["coordenador", "Coordenadora Um", 26400, "Bonificação"],
      ["coordenador", "Coordenador Dois", 26400, "Bonificação"],
      ["diretor", "Diretor Exemplo", 120600, "Comissão"],
    ]);
  });

  it("papel sem pessoa vira um bloco vazio para preencher", () => {
    const e = entrada();
    delete e.pessoas.diretor;
    const b = montarDadosOS(e).beneficiarios.find((x) => x.papel === "diretor");
    expect(b?.nome).toEqual({ valor: "", origem: "manual" });
  });

  it("papel com valor zero não gera bloco", () => {
    const e = entrada();
    e.regra = { ...regraLiv, papeis: regraLiv.papeis.map((p) => (p.papel === "diretor" ? { ...p, valorFixoCentavos: 0 } : p)) };
    expect(montarDadosOS(e).beneficiarios.some((b) => b.papel === "diretor")).toBe(false);
  });

  it("aplica ajustes salvos por CPF por cima do CV e marca como editado", () => {
    const e = entrada();
    e.ajustes = [
      { documento: "55555555555", campo: "pix", valor: "chave-nova" },
      { documento: "22222222222", campo: "conta", valor: "999-9" },
    ];
    const r = montarDadosOS(e);
    const diretor = r.beneficiarios.find((b) => b.papel === "diretor");
    const gerente = r.beneficiarios.find((b) => b.papel === "gerenciaDomma");
    expect(diretor?.pix).toEqual({ valor: "chave-nova", origem: "editado" });
    expect(gerente?.conta).toEqual({ valor: "999-9", origem: "editado" });
    expect(gerente?.banco).toEqual({ valor: "Banco A", origem: "cv" });
  });

  it("pessoa vinda do CV só com o nome: reaproveita CPF e dados bancários salvos antes para esse nome", () => {
    const e = entrada();
    e.pessoas.diretor = [pessoaCV("Diretor Do Cadastro")];
    e.ajustes = [
      { documento: "99999999999", campo: "nome", valor: "Diretor do Cadastro" },
      { documento: "99999999999", campo: "pix", valor: "pix-salvo" },
      { documento: "99999999999", campo: "banco", valor: "Banco Z" },
    ];
    const d = montarDadosOS(e).beneficiarios.find((b) => b.papel === "diretor");
    expect(d?.documento).toEqual({ valor: "99999999999", origem: "editado" });
    expect(d?.pix).toEqual({ valor: "pix-salvo", origem: "editado" });
    expect(d?.banco.valor).toBe("Banco Z");
  });

  it("nome do CV sem dados salvos continua só com o nome (e gera pendências de documento e pagamento)", () => {
    const e = entrada();
    e.pessoas.diretor = [pessoaCV("Pessoa Nova")];
    const os = montarDadosOS(e);
    const msgs = listarPendencias(os).map((x) => x.mensagem);
    expect(msgs).toContain("Diretor(a) House (Pessoa Nova): informe o CPF/CNPJ.");
    expect(msgs).toContain("Diretor(a) House (Pessoa Nova): informe a chave Pix ou banco, agência e conta.");
  });

  it("usa as configurações no cabeçalho e no aviso", () => {
    expect(os.cabecalho).toMatchObject({ diretorVendas: "Dir Vendas" });
    expect(os.aviso).toBe("Aviso padrão");
  });

  it("no canal house o principal é o corretor", () => {
    const e = entrada();
    e.regra = REGRAS_SEED.house_antigo;
    e.venda = { ...e.venda, canal: "house" };
    e.pessoas = {};
    const r = montarDadosOS(e);
    expect(r.principal.papel).toBe("corretor");
    expect(r.principal.valorCentavos).toBe(880000);
    expect(r.beneficiarios.map((b) => b.papel)).toEqual(["gerente", "diretor", "diretorVendas"]);
  });

  it("prêmio muda o título", () => {
    const e = entrada();
    e.tipo = "premio";
    expect(montarDadosOS(e).titulo).toBe("Liberação de Prêmio");
  });
});

describe("listarPendencias", () => {
  it("Pix preenchido dispensa banco, agência e conta", () => {
    const e = entrada();
    e.pessoas.diretor = [{ ...pessoaCV("Pessoa Pix"), documento: cv("05625756775"), pix: cv("pessoa@pix.com") }];
    const msgs = listarPendencias(montarDadosOS(e)).map((x) => x.mensagem);
    expect(msgs.filter((m) => m.startsWith("Diretor(a) House (Pessoa Pix)"))).toEqual([]);
  });

  it("só falta o Pix do diretor no cenário do design", () => {
    const p = listarPendencias(montarDadosOS(entrada()));
    expect(p).toEqual([
      { campo: "beneficiarios.4.pagamento", mensagem: "Diretor(a) House (Diretor Exemplo): informe a chave Pix ou banco, agência e conta." },
    ]);
  });

  it("aponta CPF inválido e dados da SPE (a data da aprovação não é mais pedida)", () => {
    const e = entrada();
    e.pessoas.gerenciaDomma[0].documento = cv("123");
    e.spe = { ...e.spe, cnpj: cv("") };
    const campos = listarPendencias(montarDadosOS(e)).map((x) => x.campo);
    expect(campos).not.toContain("cabecalho.dataAprovacao");
    expect(campos).toContain("beneficiarios.1.documento");
    expect(campos).toContain("spe.cnpj");
  });

  it("aponta nome do beneficiário e cliente faltando", () => {
    const e = entrada();
    delete e.pessoas.viabilizador;
    e.venda = { ...e.venda, cliente: cv("") };
    const msgs = listarPendencias(montarDadosOS(e)).map((x) => x.mensagem);
    expect(msgs).toContain("Viabilizador: informe o nome.");
    expect(msgs).toContain("Informe o cliente.");
  });

  it("venda sem valor gera pendência (e nenhum bloco a pagar)", () => {
    const e = entrada();
    e.venda = { ...e.venda, valorVendaCentavos: cv(0) };
    const os = montarDadosOS(e);
    expect(listarPendencias(os).map((x) => x.mensagem)).toContain("Informe o valor da venda.");
    expect(os.beneficiarios.filter((b) => b.papel !== "diretor")).toEqual([]);
  });
});

describe("valores das regras da reserva no CV", () => {
  const comValor = (nome: string, valorCvCentavos: number) => ({ ...pessoaCV(nome), valorCvCentavos });

  function house() {
    const e = entrada();
    e.regra = REGRAS_SEED.house_antigo;
    e.venda = { ...e.venda, canal: "house" };
    e.venda.valorVendaCentavos = cv(27500000);
    e.pessoas = {
      gerente: [comValor("Gerente SG", 209480), comValor("Gerente Treinamento", 30000)],
      diretorVendas: [comValor("Diretora de Vendas", 78555)],
    };
    return e;
  }

  it("com os valores do CV: cada pessoa recebe o que o CV tem para ela e o principal vem do CV", () => {
    const os = montarDadosOS({ ...house(), valoresDoCV: true, principalCvCentavos: 602255 });
    expect(os.principal).toMatchObject({ papel: "corretor", valorCentavos: 602255, valorRegraCentavos: 687500 });
    expect(os.beneficiarios.map((b) => [b.nome.valor, b.valorCentavos, b.valorRegraCentavos])).toEqual([
      ["Gerente SG", 209480, 220000],
      ["Gerente Treinamento", 30000, 220000],
      ["Diretora de Vendas", 78555, 82500],
    ]);
    expect(os.valoresDoCV).toBe(true);
    // total = principal + todas as pessoas, como impresso
    expect(os.totalCentavos).toBe(602255 + 209480 + 30000 + 78555);
  });

  it("papel que o CV não paga (Diretor House) não vira bloco e é listado à parte, com o valor da regra", () => {
    const os = montarDadosOS({ ...house(), valoresDoCV: true, principalCvCentavos: 602255 });
    expect(os.beneficiarios.some((b) => b.papel === "diretor")).toBe(false);
    expect(os.semComissaoNoCV).toEqual([{ papel: "diretor", rotulo: "Diretor(a) House", valorRegraCentavos: 151250 }]);
  });

  it("com a regra Domma: tudo calculado como antes, sem lista de papéis omitidos", () => {
    const os = montarDadosOS({ ...house(), valoresDoCV: false, principalCvCentavos: 602255 });
    expect(os.principal.valorCentavos).toBe(687500);
    expect(os.beneficiarios.map((b) => [b.papel, b.valorCentavos])).toEqual([
      ["gerente", 220000],
      ["gerente", 220000],
      ["diretor", 151250],
      ["diretorVendas", 82500],
    ]);
    expect(os.semComissaoNoCV).toEqual([]);
    expect(os.valoresDoCV).toBe(false);
  });

  it("pessoa sem valor no CV (incluída à mão) usa o valor da regra; principal sem valor no CV usa a regra", () => {
    const e = house();
    e.pessoas.diretor = [pessoaCV("Incluído à mão")];
    const os = montarDadosOS({ ...e, valoresDoCV: true, principalCvCentavos: null });
    expect(os.principal.valorCentavos).toBe(687500);
    expect(os.beneficiarios.find((b) => b.papel === "diretor")?.valorCentavos).toBe(151250);
    expect(os.semComissaoNoCV).toEqual([]);
  });

  it("o papel principal vem da regra (imobiliária no imob, corretor no house)", () => {
    expect(papelPrincipalDaRegra(REGRAS_SEED.imob_ate_5)).toBe("imobiliaria");
    expect(papelPrincipalDaRegra(REGRAS_SEED.house_antigo)).toBe("corretor");
  });
});

describe("corretor adicional do CV", () => {
  const e = () => {
    const x = entrada();
    x.regra = REGRAS_SEED.house_antigo;
    x.venda = { ...x.venda, canal: "house" };
    x.venda.valorVendaCentavos = cv(27500000);
    x.pessoas = {
      diretorVendas: [{ ...pessoaCV("Diretora de Vendas"), valorCvCentavos: 78555 }],
      corretorExtra: [{ ...pessoaCV("Corretora Adicional"), valorCvCentavos: 26185 }],
    };
    return x;
  };

  it("vira bloco 'Corretor(a) adicional' com o valor do CV, mesmo fora da regra Domma", () => {
    const os = montarDadosOS({ ...e(), valoresDoCV: true, principalCvCentavos: 602255 });
    const extra = os.beneficiarios.find((b) => b.papel === "corretorExtra");
    expect(extra).toMatchObject({ rotulo: "Corretor(a) adicional", valorCentavos: 26185, valorRegraCentavos: 0, tipoValor: "Comissão" });
    expect(os.totalCentavos).toBe(602255 + 78555 + 26185);
  });

  it("com a regra Domma o corretor adicional não entra (a regra não o prevê)", () => {
    const os = montarDadosOS({ ...e(), valoresDoCV: false });
    expect(os.beneficiarios.some((b) => b.papel === "corretorExtra")).toBe(false);
  });

  it("pessoa fora da regra sem valor no CV (incluída à mão) não vira bloco escondido", () => {
    const x = e();
    x.pessoas.corretorExtra = [pessoaCV("Sem valor")];
    expect(montarDadosOS({ ...x, valoresDoCV: true }).beneficiarios.some((b) => b.papel === "corretorExtra")).toBe(false);
  });
});
