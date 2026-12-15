import { describe, expect, it } from "vitest";
import { COMISSOES_1230, CORRETORES_1230, USUARIOS_1230 } from "./reserva-1230";
import { atribuirPapeis, extrairDadosPessoa, idsDeCorretores, idsDeUsuarios, linhasDePessoas, mascararDados, montarPessoasCV, pessoaDoCV, valorPrincipalDoCV } from "../pessoas";

const comissoes = [
  { id: 1, idreserva: 4821, para: "CR", quem: 900, descricao: "Corretor", tipo: "C", porcentagem: 2.5, valor: 0 },
  { id: 2, idreserva: 4821, para: "UA", quem: 11, descricao: "Gerente de vendas", tipo: "C", porcentagem: 0.8, valor: 0 },
  { id: 3, idreserva: 4821, para: "UA", quem: 12, descricao: "Diretor House", tipo: "C", porcentagem: 0.55, valor: 0 },
  { id: 4, idreserva: 4821, para: "UA", quem: 13, descricao: "Diretor de Vendas", tipo: "C", porcentagem: 0.3, valor: 0 },
  { id: 5, idreserva: 4821, para: "CP", quem: 14, descricao: "Coordenação do produto", tipo: "C", tipo_valor: "V", valor: "264.00", porcentagem: 0 },
  { id: 6, idreserva: 4821, para: "IR", quem: 700, descricao: "Imobiliária", tipo: "I", porcentagem: 4.2 },
];

const usuarios = [
  { idusuario: 11, usuario: "Gerente Exemplo" },
  { idusuario: 12, usuario: "Diretor Exemplo" },
  { idusuario: 13, usuario: "Diretora Vendas Exemplo" },
  { idusuario: 14, usuario: "Coordenadora Exemplo", cpf: "333.333.333-33", banco: "Banco B", numero_agencia: "1284", digito_agencia: "0", numero_conta: "26049", digito_conta: "5", banco_chave_pix: "coord@exemplo.com" },
];

describe("extrairDadosPessoa", () => {
  it("lê só o nome quando o cadastro não traz mais nada (caso do /usuarios_administrativos documentado)", () => {
    expect(extrairDadosPessoa(usuarios[0])).toEqual({ nome: "Gerente Exemplo", documento: "", banco: "", agencia: "", conta: "", pix: "", titular: "" });
  });

  it("aproveita CPF, banco, agência, conta e Pix quando o CV devolve esses campos", () => {
    expect(extrairDadosPessoa(usuarios[3])).toEqual({
      nome: "Coordenadora Exemplo",
      documento: "333.333.333-33",
      banco: "Banco B",
      agencia: "1284-0",
      conta: "26049-5",
      pix: "coord@exemplo.com",
      titular: "",
    });
  });

  it("entende os nomes de campo de corretor e de pessoa/bancário", () => {
    const corretor = { nome: "Corretor Exemplo", documento: "111.111.111-11", banco: "Banco A", numero_agencia: "0001", numero_conta: "123", nome_favorecido: "Corretor Exemplo", cpf_favorecido: "111.111.111-11", nome_agencia: "Centro" };
    expect(extrairDadosPessoa(corretor)).toMatchObject({ documento: "111.111.111-11", agencia: "0001", conta: "123", titular: "Corretor Exemplo" });
    const bancario = { banco_nome: "Picpay", banco_agencia: "0001", banco_conta: "24234246-9", banco_nome_titular: "Fulano", banco_chave_pix: "chave", banco_cpf_titular: "000" };
    expect(extrairDadosPessoa(bancario)).toMatchObject({ banco: "Picpay", agencia: "0001", conta: "24234246-9", pix: "chave", titular: "Fulano", documento: "" });
  });

  it("sem registro devolve tudo vazio", () => {
    expect(extrairDadosPessoa(null).nome).toBe("");
  });
});

describe("linhas e ids de pessoas da Domma", () => {
  it("considera usuário administrativo e coordenador do produto; ignora corretor e imobiliária", () => {
    expect(linhasDePessoas(comissoes).map((l) => l.id)).toEqual([2, 3, 4, 5]);
    expect(idsDeUsuarios(comissoes)).toEqual(["11", "12", "13", "14"]);
  });

  it("uma linha com outro código mas descrição de gerente/diretor também entra", () => {
    expect(linhasDePessoas([{ para: "XX", descricao: "Gerente comercial", quem: 1 }, { para: "UI", descricao: "Gerente da imobiliária", quem: 2 }]).map((l) => l.quem)).toEqual([1]);
  });
});

describe("montarPessoasCV", () => {
  const pessoas = montarPessoasCV(comissoes, usuarios);

  it("junta a regra de comissão com o nome do cadastro pelo id (quem)", () => {
    expect(pessoas.map((p) => [p.nome, p.descricao])).toEqual([
      ["Gerente Exemplo", "Gerente de vendas"],
      ["Diretor Exemplo", "Diretor House"],
      ["Diretora Vendas Exemplo", "Diretor de Vendas"],
      ["Coordenadora Exemplo", "Coordenação do produto"],
    ]);
    expect(pessoas[0].rotulo).toBe("Gerente Exemplo — Gerente de vendas");
  });

  it("guarda o percentual e o valor da regra no CV", () => {
    expect(pessoas[0].percentual).toBe(0.8);
    expect(pessoas[3].valorCentavos).toBe(26400);
  });

  it("sem o cadastro, mantém a pessoa com a descrição para o usuário escolher", () => {
    const sem = montarPessoasCV(comissoes, []);
    expect(sem[0].nome).toBe("");
    expect(sem[0].rotulo).toBe("(sem nome no CV) — Gerente de vendas");
  });

  it("não repete a mesma regra duas vezes", () => {
    expect(montarPessoasCV([comissoes[1], comissoes[1]], usuarios)).toHaveLength(1);
  });
});

describe("atribuirPapeis", () => {
  const pessoas = montarPessoasCV(comissoes, usuarios);

  it("regra HOUSE: gerente, diretor e diretor de vendas pela descrição; coordenador só se a regra tiver esse papel", () => {
    const r = atribuirPapeis(pessoas, ["corretor", "gerente", "diretor", "diretorVendas"]);
    expect(r.gerente?.[0].nome).toBe("Gerente Exemplo");
    expect(r.diretor?.[0].nome).toBe("Diretor Exemplo");
    expect(r.diretorVendas?.[0].nome).toBe("Diretora Vendas Exemplo");
    expect(r.coordenador).toBeUndefined();
  });

  it("'Diretor de Vendas' não cai em diretor (prioridade)", () => {
    const r = atribuirPapeis(pessoas, ["diretor", "diretorVendas"]);
    expect(r.diretor?.map((p) => p.nome)).toEqual(["Diretor Exemplo"]);
  });

  it("regra IMOB com gerência Domma e coordenador", () => {
    const r = atribuirPapeis(pessoas, ["imobiliaria", "viabilizador", "gerenciaDomma", "coordenador", "diretor"]);
    expect(r.gerenciaDomma?.[0].nome).toBe("Gerente Exemplo");
    expect(r.coordenador?.[0].nome).toBe("Coordenadora Exemplo");
  });

  it("CP vira coordenador mesmo sem a palavra na descrição", () => {
    const p = montarPessoasCV([{ para: "CP", quem: 14, descricao: "Regra 7" }], usuarios);
    expect(atribuirPapeis(p, ["coordenador"]).coordenador).toHaveLength(1);
  });

  it("vários coordenadores no mesmo papel", () => {
    const duas = montarPessoasCV(
      [{ para: "CP", quem: 14, descricao: "Coordenador 1" }, { para: "CP", quem: 11, descricao: "Coordenador 2" }],
      usuarios,
    );
    expect(atribuirPapeis(duas, ["coordenador"]).coordenador).toHaveLength(2);
  });

  it("o que não casa com nenhum papel da regra fica de fora (disponível no seletor)", () => {
    expect(atribuirPapeis(pessoas, ["corretor"])).toEqual({});
  });
});

describe("pessoaDoCV", () => {
  it("marca todos os campos como vindos do CV e usa o nome como titular quando não há", () => {
    const p = pessoaDoCV(montarPessoasCV(comissoes, usuarios)[0]);
    expect(p.nome).toEqual({ valor: "Gerente Exemplo", origem: "cv" });
    expect(p.titular.valor).toBe("Gerente Exemplo");
    expect(p.pix.origem).toBe("cv");
  });
});

describe("mascararDados", () => {
  it("troca nomes, documentos e dados bancários por «texto N» e mantém códigos, ids e valores", () => {
    const m = mascararDados({ dados: [{ idusuario: 14, usuario: "Coordenadora Exemplo", cpf: "333.333.333-33", para: "UA", porcentagem: 0.8, banco_chave_pix: "coord@exemplo.com", descricao: "Gerente" }] }) as { dados: Record<string, unknown>[] };
    expect(m.dados[0]).toEqual({ idusuario: 14, usuario: "«texto 20»", cpf: "«texto 14»", para: "UA", porcentagem: 0.8, banco_chave_pix: "«texto 17»", descricao: "Gerente" });
  });
});

describe("reserva 1230 (dados reais, nomes fictícios)", () => {
  it("considera as regras atuais (ativo S) de usuários da Domma e do outro corretor (CC)", () => {
    expect(linhasDePessoas(COMISSOES_1230).map((l) => l.id)).toEqual([14545, 14548, 14549, 14551]);
    // o Diretor House (137) só aparece em regras antigas: não é buscado nem listado
    expect(idsDeUsuarios(COMISSOES_1230)).toEqual(["153", "165", "44"]);
    expect(idsDeCorretores(COMISSOES_1230)).toEqual(["295"]);
  });

  const pessoas = montarPessoasCV(COMISSOES_1230, USUARIOS_1230, CORRETORES_1230);

  it("monta cada pessoa com nome, perfil e o valor da regra atual (inclusive o corretor adicional)", () => {
    expect(pessoas.map((p) => [p.nome, p.perfil, p.valorCentavos])).toEqual([
      ["Gerente SG Exemplo", "Gerente Domma SG", 209480],
      ["Corretora Adicional Exemplo", "Corretor", 26185],
      ["Gerente Treinamento Exemplo", "Gerente Treinamento e Desenvolvimento", 30000],
      ["Diretora de Vendas Exemplo", "Diretor de Vendas", 78555],
    ]);
    expect(pessoas[0].rotulo).toBe("Gerente SG Exemplo — Gerente Domma SG");
  });

  it("o corretor adicional traz CPF, banco, agência e conta do cadastro de corretor", () => {
    const ana = pessoas[1];
    expect(ana).toMatchObject({ documento: "555.555.555-55", banco: "Banco C", agencia: "1234-5", conta: "98765-0", titular: "Corretora Adicional Exemplo" });
  });

  it("o total das regras atuais fecha com o do CV (R$ 9.464,75), contando o corretor da reserva", () => {
    const somaPessoas = pessoas.reduce((s, p) => s + (p.valorCentavos ?? 0), 0);
    expect(somaPessoas + (valorPrincipalDoCV(COMISSOES_1230, "corretor") ?? 0)).toBe(946475);
  });

  it("papel pelo perfil: regra HOUSE (gerente, diretor, diretor de vendas) e o corretor adicional à parte", () => {
    const r = atribuirPapeis(pessoas, ["corretor", "gerente", "diretor", "diretorVendas"]);
    expect(r.gerente?.map((p) => p.nome)).toEqual(["Gerente SG Exemplo", "Gerente Treinamento Exemplo"]);
    expect(r.diretorVendas?.map((p) => p.nome)).toEqual(["Diretora de Vendas Exemplo"]);
    expect(r.diretor).toBeUndefined(); // o CV não paga Diretor House nesta reserva
    expect(r.corretorExtra?.map((p) => p.nome)).toEqual(["Corretora Adicional Exemplo"]);
  });

  it("regra com gerência Domma em vez de gerente", () => {
    const r = atribuirPapeis(pessoas, ["imobiliaria", "gerenciaDomma", "diretor", "diretorVendas"]);
    expect(r.gerenciaDomma).toHaveLength(2);
  });

  it("valor do corretor (CR) é a regra atual, não a antiga", () => {
    expect(valorPrincipalDoCV(COMISSOES_1230, "corretor")).toBe(602255);
    expect(valorPrincipalDoCV(COMISSOES_1230, "imobiliaria")).toBeNull();
  });

  it("a pessoa vai para o formulário com o valor da comissão dela", () => {
    expect(pessoaDoCV(pessoas[3]).valorCvCentavos).toBe(78555);
    expect(pessoaDoCV(pessoas[1]).documento).toEqual({ valor: "555.555.555-55", origem: "cv" });
  });

  it("uma pessoa com duas regras atuais recebe a soma, e a mesma linha repetida não conta duas vezes", () => {
    const duas = [
      { id: 1, ativo: "S", para: "UA", quem: 44, valor: 100, porcentagem: 0.1 },
      { id: 2, ativo: "S", para: "UA", quem: 44, valor: 50.5, porcentagem: 0.05 },
      { id: 2, ativo: "S", para: "UA", quem: 44, valor: 50.5, porcentagem: 0.05 },
    ];
    const r = montarPessoasCV(duas, USUARIOS_1230);
    expect(r).toHaveLength(1);
    expect(r[0].valorCentavos).toBe(15050);
  });

  it("imobiliária da reserva (IR) é o destinatário principal no canal imob", () => {
    expect(valorPrincipalDoCV([{ ativo: "S", para: "IR", valor: 14784 }, { ativo: "N", para: "IR", valor: 1 }], "imobiliaria")).toBe(1478400);
  });
});
