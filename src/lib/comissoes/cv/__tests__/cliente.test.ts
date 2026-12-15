import { describe, expect, it, vi } from "vitest";
import { aPartirDeDaReserva, buscarVenda, ErroCV, type buscarNoCV, type RespostaBusca } from "../cliente";

vi.mock("@/lib/comissoes/banco", () => ({ banco: {} }));

const reserva = {
  idreserva: 4821,
  empreendimento: "Seleto Primavera",
  bloco: "Bloco 01",
  unidade: "305",
  cliente: "Cliente Exemplo",
  corretor: "Corretor Exemplo",
  imobiliaria: "Imobiliária Exemplo",
  valor_contrato: "352000.00",
  idunidade: 77,
  data_cad: "2026-10-01 10:15:26",
};

// Sem o valor de tabela na reserva, a busca precisa ler o preço da unidade.
const reservaSemTabela = reserva;
const reservaComTabela = { ...reserva, vgv_tabela: "364000.00" };

const serieAto = { serie: "Ato", valor: "12000.00", parcela_quantidade: 1 };

const resp = (encontrado: unknown, extra: Partial<RespostaBusca> = {}): RespostaBusca => ({
  encontrado: encontrado as never,
  paginasLidas: 1,
  totalPaginas: 1,
  truncado: false,
  ...extra,
});

type Busca = typeof buscarNoCV;
// SPE do empreendimento (cadastros de empreendimentos e de empresas do CV).
const EMPREENDIMENTOS = [{ idempreendimento: 5, nome: "Seleto Primavera", idempresa: 11 }];
const EMPRESAS = {
  empresas: [{ idempresa: 11, razao_social: "SPE Primavera 2 Ltda", cnpj: "51717702000121", endereco: { endereco: "Rua A", numero: "10", bairro: "Centro", cidade: { nome: "Duque de Caxias" }, estado: { nome: "Rio de Janeiro" }, cep: "25000000" } }],
};
const fakeBusca = (fn: (recurso: string) => RespostaBusca | Promise<RespostaBusca>) =>
  vi.fn<Busca>(async (recurso) => (recurso === "empreendimentoCadastro" ? resp(null, { consulta: EMPREENDIMENTOS }) : recurso === "empresaCadastro" ? resp(null, { consulta: EMPRESAS }) : fn(recurso)));

describe("buscarVenda", () => {
  it("por número da reserva: acha a reserva e depois a unidade, em sequência", async () => {
    const busca = fakeBusca((recurso) =>
      recurso === "reservas" ? resp(reserva) : recurso === "unidades" ? resp({ valor: "364000.00" }) : resp(serieAto, { encontrados: [serieAto] as never }),
    );
    const r = await buscarVenda({ idreserva: " 4821 " }, busca);
    expect(r.achou).toBe(true);
    // pelo número, tenta o atalho (1 página a partir do número); achou, não faz a busca completa
    expect(busca.mock.calls.map((c) => c[0])).toEqual(["reservas", "unidades", "condicoes", "comissoesReserva", "empreendimentoCadastro", "empresaCadastro"]);
    expect(busca.mock.calls[0][1]).toEqual([{ campo: "idreserva", valor: "4821" }]);
    expect(busca.mock.calls[0][2]).toBe(1);
    expect(busca.mock.calls[0][3]).toEqual({ aPartirReferencia: 4821 });
    expect(busca.mock.calls[1][1]).toEqual([{ campo: "idunidade", valor: "77" }]);
    expect(busca.mock.calls[1][2]).toBe(3);
    expect(r.venda.campos).toMatchObject({ valorVenda: "12.000,00", vendaPorSeries: true, valorUnidade: "364.000,00", desconto: "12.000,00" });
    expect(r.avisos).toEqual([]);
    expect(r.venda.campos.valorAto).toBe("12.000,00");
    // as séries são pedidas com todas as linhas e a partir de 1 dia antes da reserva
    expect(busca.mock.calls[2][1]).toEqual([{ campo: "idreserva", valor: "4821" }]);
    expect(busca.mock.calls[2][3]).toEqual({ todos: true, aPartirDe: "2026-09-30" });
  });

  it("falha ao ler as condições não derruba a busca e avisa do ato e do desconto", async () => {
    const busca = fakeBusca((recurso) => {
      if (recurso === "condicoes") throw new Error("limite");
      return recurso === "reservas" ? resp(reserva) : resp({ valor: "364000.00" });
    });
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.achou).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/condições de pagamento/);
    expect(r.venda.campos.valorAto).toBeUndefined();
  });

  it("reserva sem condições no CV avisa", async () => {
    const busca = fakeBusca((recurso) =>
      recurso === "reservas" ? resp(reserva) : recurso === "unidades" ? resp({ valor: "364000.00" }) : resp(null, { encontrados: [] }),
    );
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.avisos.join(" ")).toMatch(/não tem condições de pagamento/);
  });

  it("por empreendimento, bloco e unidade", async () => {
    const busca = fakeBusca((recurso) => (recurso === "reservas" ? resp(reserva) : resp(null)));
    const r = await buscarVenda({ empreendimento: "Primavera", bloco: "1", unidade: "305" }, busca);
    expect(busca.mock.calls[0][1]).toEqual([
      { campo: "empreendimento", valor: "Primavera", modo: "contem" },
      { campo: "bloco", valor: "1", modo: "codigo" },
      { campo: "unidade", valor: "305", modo: "codigo" },
    ]);
    expect(r.avisos[0]).toMatch(/Não achei a unidade/);
  });

  it("não achou: explica o alcance da busca", async () => {
    const r = await buscarVenda({ idreserva: "1" }, fakeBusca(() => resp(null, { paginasLidas: 8, totalPaginas: 20, truncado: true })));
    expect(r.achou).toBe(false);
    expect(r.mensagem).toMatch(/8 primeiras páginas de 20/);
  });

  it("falha ao ler a unidade não derruba a busca da reserva", async () => {
    const busca = fakeBusca((recurso) => {
      if (recurso === "unidades") throw new Error("limite");
      return resp(reserva);
    });
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.achou).toBe(true);
    expect(r.avisos[0]).toMatch(/preço da unidade/);
  });

  it("reserva sem idunidade avisa e não consulta unidades", async () => {
    const busca = fakeBusca(() => resp({ ...reserva, idunidade: null }));
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(busca.mock.calls.map((c) => c[0])).not.toContain("unidades");
    expect(r.avisos[0]).toMatch(/não indica a unidade/);
  });
});

describe("aPartirDeDaReserva", () => {
  it("é um dia antes da criação da reserva", () => {
    expect(aPartirDeDaReserva({ data_cad: "2026-10-01 10:15:26" })).toBe("2026-09-30");
    expect(aPartirDeDaReserva({ data_cad: "2026-03-01" })).toBe("2026-02-28");
    expect(aPartirDeDaReserva({ data_cad: "2026-01-01" })).toBe("2025-12-31");
  });
  it("sem data, não filtra", () => {
    expect(aPartirDeDaReserva({})).toBeUndefined();
    expect(aPartirDeDaReserva({ data_cad: "ontem" })).toBeUndefined();
  });
});

describe("rapidez da busca", () => {
  it("com o valor de tabela na reserva, não consulta /unidades (a etapa mais lenta)", async () => {
    const busca = fakeBusca((recurso) => (recurso === "reservas" ? resp(reservaComTabela) : resp(serieAto, { encontrados: [serieAto] as never })));
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(busca.mock.calls.map((c) => c[0])).toEqual(["reservas", "condicoes", "comissoesReserva", "empreendimentoCadastro", "empresaCadastro"]);
    expect(r.venda.campos).toMatchObject({ valorUnidade: "364.000,00", desconto: "12.000,00", valorAto: "12.000,00" });
    // a SPE do empreendimento vem do CV: razão social, CNPJ e endereço do rodapé da OS
    expect(r.venda.campos).toMatchObject({ razaoSocial: "SPE Primavera 2 Ltda", cnpj: "51.717.702/0001-21", endereco: "Rua A, 10 - Centro, Duque de Caxias - Rio de Janeiro, CEP 25000-000" });
    expect(r.venda.doCV).toEqual(expect.arrayContaining(["razaoSocial", "cnpj", "endereco"]));
    expect(r.avisos).toEqual([]);
  });

  it("o atalho não achou: cai na busca completa, sem filtro de referência", async () => {
    let chamadas = 0;
    const busca = fakeBusca((recurso) => {
      if (recurso !== "reservas") return resp(serieAto, { encontrados: [serieAto] as never });
      chamadas++;
      return chamadas === 1 ? resp(null, { paginasLidas: 1, totalPaginas: 9, truncado: true }) : resp(reservaComTabela);
    });
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.achou).toBe(true);
    const reservas = busca.mock.calls.filter((c) => c[0] === "reservas");
    expect(reservas).toHaveLength(2);
    expect(reservas[0][3]).toEqual({ aPartirReferencia: 4821 });
    expect(reservas[1][3]).toBeUndefined();
  });

  it("falha do atalho (que não seja de configuração) também cai na busca completa", async () => {
    let chamadas = 0;
    const busca = fakeBusca((recurso) => {
      if (recurso !== "reservas") return resp(serieAto, { encontrados: [serieAto] as never });
      if (++chamadas === 1) throw new Error("o CV não gostou do parâmetro");
      return resp(reservaComTabela);
    });
    expect((await buscarVenda({ idreserva: "4821" }, busca)).achou).toBe(true);
  });

  it("erro de configuração (token, endereço) não é escondido pelo atalho", async () => {
    const busca = fakeBusca(() => {
      throw new ErroCV("cv_credenciais", "O CV recusou o e-mail/token configurados.");
    });
    await expect(buscarVenda({ idreserva: "4821" }, busca)).rejects.toThrow(/recusou/);
    expect(busca).toHaveBeenCalledTimes(1);
  });

  it("busca por empreendimento/bloco/unidade não usa o atalho", async () => {
    const busca = fakeBusca((recurso) => (recurso === "reservas" ? resp(reservaComTabela) : resp(null, { encontrados: [] })));
    await buscarVenda({ empreendimento: "Primavera", bloco: "1", unidade: "305" }, busca);
    expect(busca.mock.calls[0][3]).toBeUndefined();
  });

  it("avisa cada etapa para a tela mostrar o andamento", async () => {
    const etapas: string[] = [];
    const busca = fakeBusca((recurso) => (recurso === "reservas" ? resp(reservaSemTabela) : resp({ valor: "364000.00" }, { encontrados: [] })));
    await buscarVenda({ idreserva: "4821" }, busca, (e) => etapas.push(e));
    expect(etapas).toEqual(["reserva", "unidade", "condicoes"]);
  });
});

describe("pessoas da reserva (quem recebe)", () => {
  const regrasComissao = [
    { id: 1, idreserva: 4821, para: "CR", quem: 900, descricao: "Corretor", porcentagem: 2.5 },
    { id: 2, idreserva: 4821, para: "UA", quem: 11, descricao: "Gerente", porcentagem: 0.8 },
    { id: 3, idreserva: 4821, para: "UA", quem: 12, descricao: "Diretor House", porcentagem: 0.55 },
  ];
  const cadastro = [
    { idusuario: 11, usuario: "Gerente Exemplo" },
    { idusuario: 12, usuario: "Diretor Exemplo" },
  ];
  const comPessoas = () =>
    fakeBusca((recurso) => {
      if (recurso === "reservas") return resp(reservaComTabela);
      if (recurso === "comissoesReserva") return resp(null, { encontrados: regrasComissao as never });
      if (recurso === "usuariosAdm") return resp(null, { encontrados: cadastro as never });
      return resp(null, { encontrados: [serieAto] as never });
    });

  it("lê as regras de comissão e os usuários citados, em uma única consulta de cadastro", async () => {
    const busca = comPessoas();
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    const usuarios = busca.mock.calls.filter((c) => c[0] === "usuariosAdm");
    expect(usuarios).toHaveLength(1);
    expect(usuarios[0][1]).toEqual([{ campo: "idusuario", valor: "11,12", modo: "em" }]);
    // o corretor da reserva (CR) entra primeiro, para aparecer na lista de recebedores
    expect(r.pessoas.map((p) => [p.nome, p.descricao])).toEqual([
      ["", "Corretor"],
      ["Gerente Exemplo", "Gerente"],
      ["Diretor Exemplo", "Diretor House"],
    ]);
    expect(r.brutos?.comissoes).toHaveLength(3);
    expect(r.brutos?.usuarios).toHaveLength(2);
  });

  it("avisa a etapa de pessoas só quando há usuários a buscar", async () => {
    const etapas: string[] = [];
    await buscarVenda({ idreserva: "4821" }, comPessoas(), (e) => etapas.push(e));
    expect(etapas).toContain("pessoas");
  });

  it("falha ao ler as comissões não derruba a busca", async () => {
    const busca = fakeBusca((recurso) => {
      if (recurso === "comissoesReserva") throw new Error("limite");
      return recurso === "reservas" ? resp(reservaComTabela) : resp(null, { encontrados: [serieAto] as never });
    });
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.achou).toBe(true);
    expect(r.avisos.join(" ")).not.toMatch(/quem recebe as comissões|regras de comissão/);
    expect(r.venda.campos.valorAto).toBe("12.000,00");
  });

  it("falha ao ler o cadastro dos usuários mantém as pessoas, sem nome, e avisa", async () => {
    const busca = fakeBusca((recurso) => {
      if (recurso === "usuariosAdm") throw new Error("fora do ar");
      if (recurso === "reservas") return resp(reservaComTabela);
      if (recurso === "comissoesReserva") return resp(null, { encontrados: regrasComissao as never });
      return resp(null, { encontrados: [serieAto] as never });
    });
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.pessoas).toHaveLength(3); // corretor da reserva + os dois usuários
    expect(r.pessoas.find((p) => p.para === "UA")?.nome).toBe("");
    expect(r.avisos.join(" ")).toMatch(/cadastro dos usuários/);
  });

  it("reserva sem regras de comissão no CV não avisa: o corretor vem da própria reserva", async () => {
    const busca = fakeBusca((recurso) => (recurso === "reservas" ? resp({ ...reservaComTabela, idcorretor: 900 }) : resp(null, { encontrados: [] })));
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.avisos.join(" ")).not.toMatch(/regras de comissão/);
    expect(r.pessoas.map((p) => [p.para, p.quem])).toContainEqual(["CR", "900"]);
    expect(r.brutos?.comissoes).toEqual([]);
  });
});

describe("corretor adicional (CC)", () => {
  const regras = [
    { id: 1, ativo: "S", idreserva: 4821, para: "CR", quem: 301, valor: "6022.55" },
    { id: 2, ativo: "S", idreserva: 4821, para: "UA", quem: 44, valor: "785.55" },
    { id: 3, ativo: "S", idreserva: 4821, para: "CC", quem: 295, valor: "261.85" },
  ];
  const cadastroUsuarios = [{ idusuario: 44, usuario: "Diretora de Vendas", perfil: "Diretor de Vendas" }];
  const cadastroCorretores = [{ idcorretor: 295, nome: "Corretora Adicional", documento: "555.555.555-55", banco: "Banco C", numero_agencia: "1234", numero_conta: "98765" }];
  const fake = () =>
    fakeBusca((recurso) => {
      if (recurso === "reservas") return resp(reservaComTabela);
      if (recurso === "comissoesReserva") return resp(null, { encontrados: regras as never });
      if (recurso === "usuariosAdm") return resp(null, { encontrados: cadastroUsuarios as never });
      if (recurso === "corretores") return resp(null, { encontrados: cadastroCorretores as never });
      return resp(null, { encontrados: [serieAto] as never });
    });

  it("lê o cadastro de corretores do CC e junta com o de usuários, cada um em uma consulta", async () => {
    const busca = fake();
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    // corretor da reserva (301) e corretor adicional (295) numa só consulta de cadastro de corretores
    expect(busca.mock.calls.find((c) => c[0] === "corretores")?.[1]).toEqual([{ campo: "idcorretor", valor: "301,295", modo: "em" }]);
    expect(busca.mock.calls.find((c) => c[0] === "usuariosAdm")?.[1]).toEqual([{ campo: "idusuario", valor: "44", modo: "em" }]);
    expect(r.pessoas.map((p) => [p.nome, p.perfil, p.valorCentavos])).toEqual([
      ["", "Corretor", 602255], // o cadastro de corretores deste teste só traz o 295
      ["Diretora de Vendas", "Diretor de Vendas", 78555],
      ["Corretora Adicional", "Corretor", 26185],
    ]);
    expect(r.pessoas.find((p) => p.para === "CC")).toMatchObject({ documento: "555.555.555-55", banco: "Banco C", agencia: "1234", conta: "98765" });
    expect(r.brutos?.corretores).toHaveLength(1);
  });

  it("sem usuários, só com corretor adicional, não consulta /usuarios_administrativos", async () => {
    const busca = fakeBusca((recurso) => {
      if (recurso === "reservas") return resp(reservaComTabela);
      if (recurso === "comissoesReserva") return resp(null, { encontrados: [regras[2]] as never });
      if (recurso === "corretores") return resp(null, { encontrados: cadastroCorretores as never });
      return resp(null, { encontrados: [serieAto] as never });
    });
    await buscarVenda({ idreserva: "4821" }, busca);
    expect(busca.mock.calls.map((c) => c[0])).not.toContain("usuariosAdm");
  });

  it("falha no cadastro de corretores mantém a pessoa (sem dados) e avisa", async () => {
    const busca = fakeBusca((recurso) => {
      if (recurso === "corretores") throw new Error("fora do ar");
      if (recurso === "reservas") return resp(reservaComTabela);
      if (recurso === "comissoesReserva") return resp(null, { encontrados: regras as never });
      if (recurso === "usuariosAdm") return resp(null, { encontrados: cadastroUsuarios as never });
      return resp(null, { encontrados: [serieAto] as never });
    });
    const r = await buscarVenda({ idreserva: "4821" }, busca);
    expect(r.pessoas.find((p) => p.para === "CC")?.nome).toBe("");
    expect(r.avisos.join(" ")).toMatch(/cadastro do corretor/);
  });
});
