import { describe, expect, it } from "vitest";
import { dadosDeCorretor, dadosDeUsuarioAdm, extrairGenerico } from "../cadastros";
import { buscarVenda, type buscarNoCV, type RespostaBusca } from "../cliente";
import { COMISSOES_1230, CORRETORES_1230, USUARIOS_1230 } from "./reserva-1230";

describe("leitura tolerante dos cadastros (pelo nome dos campos)", () => {
  it("acha banco, agência, conta e Pix mesmo em objetos aninhados com outros nomes", () => {
    const g = extrairGenerico({ dados: { conta_bancaria: { banco: "Banco X", agencia: "10", digito_agencia: "1", conta: "55", digito_conta: "6", chave_pix: "a@b.com" } } });
    expect(g).toMatchObject({ banco: "Banco X", agencia: "10-1", conta: "55-6", pix: "a@b.com" });
  });

  it("não confunde telefone de contato com conta, nem o id do banco com o nome", () => {
    const g = extrairGenerico({ telefone_contato: "21999990000", idbanco: 341, numero_conta: "7", digito_conta: "2" });
    expect(g.conta).toBe("7-2");
    expect(g.banco).toBe("Itaú");
  });

  it("usuário administrativo com os dados de faturamento fora de `dados_faturamento` ainda sai com conta", () => {
    const d = dadosDeUsuarioAdm({ usuarios: [{ idusuario_cv: 9, nome: "Fulano", agencia_faturamento: "0123", numero_conta_faturamento: "999", digito_conta_faturamento: "1", banco_faturamento: "Banco Y" }] });
    expect(d).toMatchObject({ nome: "Fulano", banco: "Banco Y", agencia: "0123", conta: "999-1" });
  });

  it("corretor sem lista de contas, com os campos soltos, também é lido", () => {
    const d = dadosDeCorretor({ corretor: [{ nome: "Beltrano", documento: "11111111111", banco: "Banco Z", numero_agencia: "5", numero_conta: "8", digito_conta: "0", chave_pix: "11111111111" }] });
    expect(d).toMatchObject({ banco: "Banco Z", agencia: "5", conta: "8-0", pix: "11111111111" });
  });

  it("o que o leitor principal já achou não é trocado", () => {
    const d = dadosDeCorretor({ corretor: [{ nome: "X", documento: "1", informacoes_bancarias: [{ banco: "Banco Certo", agencia: "1", conta: "2" }], outro: { banco: "Banco Errado" } }] });
    expect(d?.banco).toBe("Banco Certo");
  });
});

describe("buscarVenda repete a consulta de cadastro que falha", () => {
  const reserva = { idreserva: 1230, empreendimento: "Liv Primavera", bloco: "Bloco 01", unidade: "1505", cliente: "Cliente", valor_contrato: 209000.03, vgv_tabela: 396000, data_cad: "2026-10-01 10:00:00", idunidade: 5 };
  const resp = (r: Partial<RespostaBusca>): RespostaBusca => ({ encontrado: null, paginasLidas: 1, totalPaginas: 1, truncado: false, ...r });

  it("a pessoa não fica sem dados por uma recusa passageira do CV", async () => {
    const tentativas: Record<string, number> = {};
    const busca = (async (recurso, _c, _m, opcoes) => {
      if (recurso === "reservas") return resp({ encontrado: reserva });
      if (recurso === "comissoesReserva") return resp({ encontrados: COMISSOES_1230 });
      if (recurso === "usuariosAdm") return resp({ encontrados: USUARIOS_1230 });
      if (recurso === "corretores") return resp({ encontrados: CORRETORES_1230 });
      if (recurso === "usuarioAdmCadastro" || recurso === "corretorCadastro") {
        const chave = `${recurso}:${JSON.stringify(opcoes?.parametros)}`;
        tentativas[chave] = (tentativas[chave] ?? 0) + 1;
        if (tentativas[chave] === 1) throw new Error("O CV limitou as consultas");
        if (recurso === "corretorCadastro") return resp({ consulta: { corretor: [{ nome: "Corretor", documento: "22222222222", informacoes_bancarias: [{ banco: "Banco C", agencia: "1", conta: "2" }] }] } });
        return resp({ consulta: { usuarios: [{ nome: "Usuário", documento: "33333333333", dados_faturamento: { idbanco_faturamento: 237, numero_agencia_faturamento: "0001", numero_conta_faturamento: "10", digito_conta_faturamento: "1" } }] } });
      }
      return resp({ encontrados: [] });
    }) as typeof buscarNoCV;

    const r = await buscarVenda({ idreserva: "1230" }, busca);
    expect(r.avisos.join(" ")).not.toMatch(/recusou|não trouxe os dados bancários/);
    expect(r.pessoas.every((p) => p.conta)).toBe(true);
    expect(Object.values(tentativas).every((n) => n === 2)).toBe(true);
  });
});
