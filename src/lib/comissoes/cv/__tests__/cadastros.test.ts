import { describe, expect, it } from "vitest";
import { dadosDeCorretor, dadosDeImobiliaria, dadosDeUsuarioAdm, formatarDocumento, mesclarDados, nomeDoBanco } from "../cadastros";
import { buscarVenda, type buscarNoCV, type RespostaBusca } from "../cliente";
import { atribuirPapeis } from "../pessoas";
import { COMISSOES_1230, CORRETORES_1230, USUARIOS_1230 } from "./reserva-1230";
import { CONSULTAS, parametrosDaConsulta } from "../../../../../supabase/functions/_shared/comissoes/cvFiltro";

describe("formatarDocumento", () => {
  it("coloca máscara em CPF e CNPJ só com dígitos e respeita o que já tem máscara", () => {
    expect(formatarDocumento("51606087452")).toBe("516.060.874-52");
    expect(formatarDocumento("12345678000190")).toBe("12.345.678/0001-90");
    expect(formatarDocumento("516.060.874-52")).toBe("516.060.874-52");
    expect(formatarDocumento(null)).toBe("");
  });
});

describe("dadosDeCorretor (/cadastros/corretores)", () => {
  const resposta = {
    codigo: "200",
    corretor: [
      {
        idcorretor: 295,
        nome: "Corretora Adicional",
        documento: "55555555555",
        informacoes_bancarias: [
          { tipo_de_conta: "C", banco: "Banco C", agencia: "1234", numero_agencia: 1234, digito_agencia: 5, conta: 98765, digito_conta: 0, tipo_documento: "CPF", cpf_titular: "55555555555", favorecido: "Corretora Adicional" },
        ],
      },
    ],
  };
  it("lê banco, agência, conta (com dígito), favorecido e CPF do cadastro", () => {
    expect(dadosDeCorretor(resposta)).toEqual({
      nome: "Corretora Adicional",
      documento: "555.555.555-55",
      banco: "Banco C",
      agencia: "1234-5",
      conta: "98765-0",
      pix: "",
      titular: "Corretora Adicional",
    });
  });
  it("aceita a lista no plural (sem filtro por id) e conta sem dígito", () => {
    const d = dadosDeCorretor({ corretores: [{ nome: "X", documento: "1", informacoes_bancarias: [{ banco: "B", agencia: "1", conta: "2" }] }] });
    expect(d).toMatchObject({ banco: "B", agencia: "1", conta: "2" });
  });
  it("sem conta cadastrada devolve os campos vazios, e sem corretor devolve null", () => {
    expect(dadosDeCorretor({ corretor: [{ nome: "X", documento: "1", informacoes_bancarias: [] }] })).toMatchObject({ banco: "", agencia: "", conta: "" });
    expect(dadosDeCorretor({ codigo: "404" })).toBeNull();
    expect(dadosDeCorretor(null)).toBeNull();
  });
});

describe("dadosDeImobiliaria (/cadastros/imobiliarias)", () => {
  it("lê os campos soltos e prefere o CNPJ do favorecido", () => {
    const d = dadosDeImobiliaria(
      { imobiliarias: [{ nome: "House Domma", razao_social: "House Domma LTDA", cnpj: "11111111000111", cnpj_favorecido: "22222222000122", banco: "Banco D", numero_agencia: "10", digito_agencia: "1", numero_conta: "200", digito_conta: "3", nome_favorecido: "House Domma LTDA" }] },
      "House Domma",
    );
    expect(d).toEqual({ nome: "House Domma LTDA", documento: "22.222.222/0001-22", banco: "Banco D", agencia: "10-1", conta: "200-3", pix: "", titular: "House Domma LTDA" });
  });
});

describe("dadosDeUsuarioAdm (/configuracoes/usuariosadm)", () => {
  const resposta = {
    total: 1,
    usuarios: [
      {
        idusuario_cv: 44,
        nome: "Diretora de Vendas Exemplo",
        documento: "12345678910",
        dados_faturamento: { cpf_faturamento: "12345678910", idbanco_faturamento: 237, numero_agencia_faturamento: "0123", digito_agencia_faturamento: "4", numero_conta_faturamento: "56789", digito_conta_faturamento: "0" },
      },
    ],
  };
  it("lê o CPF e a agência/conta do faturamento; o nome do banco vem da lista de usuários", () => {
    expect(dadosDeUsuarioAdm(resposta, { banco_faturamento: "Bradesco S.A." })).toEqual({
      nome: "Diretora de Vendas Exemplo",
      documento: "123.456.789-10",
      banco: "Bradesco S.A.",
      agencia: "0123-4",
      conta: "56789-0",
      pix: "",
      titular: "Diretora de Vendas Exemplo",
    });
  });
  it("sem o nome do banco na lista, traduz o código do banco", () => {
    expect(dadosDeUsuarioAdm(resposta, null)?.banco).toBe("Bradesco");
    expect(nomeDoBanco(999)).toBe("Banco 999");
    expect(nomeDoBanco(null)).toBe("");
  });
  it("sem usuário devolve null", () => {
    expect(dadosDeUsuarioAdm({ usuarios: [] })).toBeNull();
  });
});

describe("mesclarDados", () => {
  it("o cadastro só sobrescreve o que traz preenchido", () => {
    const base = { nome: "A", documento: "", banco: "Velho", agencia: "1", conta: "2", pix: "", titular: "" };
    expect(mesclarDados(base, { banco: "", documento: "999", conta: "3" })).toEqual({ ...base, documento: "999", conta: "3" });
    expect(mesclarDados(base, null)).toBe(base);
  });
});

describe("consultas de cadastro no proxy", () => {
  it("só repassa os parâmetros permitidos de cada recurso", () => {
    expect(Object.keys(CONSULTAS).sort()).toEqual(["corretorCadastro", "empreendimentoCadastro", "empresaCadastro", "imobiliariaCadastro", "usuarioAdmCadastro"]);
    expect(CONSULTAS.usuarioAdmCadastro.caminho).toBe("/api/v1/configuracoes/usuariosadm");
    expect(CONSULTAS.corretorCadastro.caminho).toBe("/api/v1/cadastros/corretores");
    expect(parametrosDaConsulta("corretorCadastro", { id: " 295 ", token: "x", limit: 1 })).toEqual({ id: "295" });
    expect(parametrosDaConsulta("usuarioAdmCadastro", { idusuario_cv: 44 })).toEqual({ idusuario_cv: "44" });
  });
  it("sem filtro com valor, recusa", () => {
    expect(parametrosDaConsulta("corretorCadastro", { id: "  " })).toBeNull();
    expect(parametrosDaConsulta("corretorCadastro", undefined)).toBeNull();
    expect(parametrosDaConsulta("reservas", { id: "1" })).toBeNull();
  });
});

describe("buscarVenda traz os dados de pagamento dos beneficiários", () => {
  const reserva = { idreserva: 1230, empreendimento: "Liv Primavera", bloco: "Bloco 01", unidade: "1505", cliente: "Cliente", valor_contrato: 209000.03, vgv_tabela: 396000, data_cad: "2026-10-01 10:00:00", idunidade: 5 };
  const resp = (r: Partial<RespostaBusca>): RespostaBusca => ({ encontrado: null, paginasLidas: 1, totalPaginas: 1, truncado: false, ...r });

  const cadastroAdm = (id: number) => ({
    consulta: {
      usuarios: [{ idusuario_cv: id, nome: USUARIOS_1230.find((u) => u.idusuario === id)?.usuario ?? `Usuário ${id}`, documento: "12345678910", dados_faturamento: { cpf_faturamento: "12345678910", idbanco_faturamento: 341, numero_agencia_faturamento: "0001", numero_conta_faturamento: String(id), digito_conta_faturamento: "9" } }],
    },
  });

  it("consulta o cadastro de cada pessoa (corretor e usuário adm) e preenche CPF, banco, agência e conta", async () => {
    const busca = (async (recurso, _c, _m, opcoes) => {
      switch (recurso) {
        case "reservas":
          return resp({ encontrado: reserva });
        case "condicoes":
          return resp({ encontrados: [], truncado: false });
        case "comissoesReserva":
          return resp({ encontrados: COMISSOES_1230 });
        case "usuariosAdm":
          return resp({ encontrados: USUARIOS_1230 });
        case "corretores":
          return resp({ encontrados: CORRETORES_1230 });
        case "corretorCadastro":
          return resp({ consulta: { corretor: [{ idcorretor: opcoes?.parametros?.id, nome: "Corretora Adicional Exemplo", documento: "55555555555", informacoes_bancarias: [{ banco: "Banco C", agencia: "1234", digito_agencia: 5, conta: 98765, digito_conta: 0, favorecido: "Corretora Adicional Exemplo" }] }] } });
        case "usuarioAdmCadastro":
          return resp(cadastroAdm(Number(opcoes?.parametros?.idusuario_cv)));
        default:
          return resp({});
      }
    }) as typeof buscarNoCV;
    const chamadas: string[] = [];
    const espia = ((r, c, m, o) => {
      chamadas.push(`${r}:${JSON.stringify(o?.parametros ?? "")}`);
      return busca(r, c, m, o);
    }) as typeof buscarNoCV;

    const r = await buscarVenda({ idreserva: "1230" }, espia);
    // uma consulta de cadastro por pessoa das regras atuais: UA 153, 165, 44 e o corretor adicional 295
    expect(chamadas).toContain('usuarioAdmCadastro:{"idusuario_cv":"153"}');
    expect(chamadas).toContain('usuarioAdmCadastro:{"idusuario_cv":"44"}');
    expect(chamadas).toContain('corretorCadastro:{"id":"295"}');

    const adicional = r.pessoas.find((p) => p.para === "CC");
    expect(adicional).toMatchObject({ documento: "555.555.555-55", banco: "Banco C", agencia: "1234-5", conta: "98765-0", titular: "Corretora Adicional Exemplo" });
    const diretora = r.pessoas.find((p) => p.quem === "44");
    expect(diretora).toMatchObject({ nome: "Diretora de Vendas Exemplo", perfil: "Diretor de Vendas", documento: "123.456.789-10", banco: "Itaú", agencia: "0001", conta: "44-9" });
    expect(r.avisos.join(" ")).not.toMatch(/dados bancários/);
    // os papéis continuam sendo escolhidos pelo perfil
    expect(atribuirPapeis(r.pessoas, ["diretorVendas", "gerente", "gerenciaDomma", "diretor"]).diretorVendas?.[0].quem).toBe("44");
  });

  it("se o CV não devolver o cadastro, avisa quantas pessoas ficaram sem dados bancários", async () => {
    const busca = (async (recurso) => {
      if (recurso === "reservas") return resp({ encontrado: reserva });
      if (recurso === "comissoesReserva") return resp({ encontrados: COMISSOES_1230 });
      if (recurso === "usuariosAdm") return resp({ encontrados: USUARIOS_1230 });
      if (recurso === "corretores") return resp({ encontrados: [] });
      if (recurso === "usuarioAdmCadastro" || recurso === "corretorCadastro") throw new Error("fora do ar");
      return resp({ encontrados: [] });
    }) as typeof buscarNoCV;
    const r = await buscarVenda({ idreserva: "1230" }, busca);
    // 3 usuários + corretor adicional + corretor da reserva: as consultas falharam (mesmo depois de repetir) e o aviso diz quais
    expect(r.avisos.join(" ")).toMatch(/recusou a consulta de 5 cadastros/);
    expect(r.avisos.join(" ")).toMatch(/não trouxe os dados bancários de .*Diretora de Vendas Exemplo/);
    expect(r.pessoas.length).toBeGreaterThan(0); // nomes e valores continuam vindo das listas
  });
});
