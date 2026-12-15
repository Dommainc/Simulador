import { describe, expect, it, vi } from "vitest";

const gravar = vi.hoisted(() => vi.fn(async (_id: string, _dados: unknown) => undefined));
vi.mock("@/lib/comissoes/banco", () => ({ banco: {} }));
vi.mock("../repositorio", () => ({ gravarDadosBancarios: gravar }));

import { completarDadosBancarios, semDadosBancarios } from "../dadosBancarios";
import type { Beneficiario } from "../repositorio";

const b = (o: Partial<Beneficiario>): Beneficiario => ({
  id: "x", tipo: "corretor", id_cv: "1", nome: "Fulano", documento: null, banco: null, agencia: null, conta: null, titular: null, pix: null, ativo: true, sincronizado_em: null, banco_consultado_em: null, atualizado_em: "", atualizado_por: null, ...o,
});
const resp = (consulta: unknown) => ({ encontrado: null, paginasLidas: 1, totalPaginas: 1, truncado: false, consulta });

describe("dados bancários dos beneficiários", () => {
  it("pendentes: ativos do CV sem banco nem conta (fixos e quem já tem ficam de fora)", () => {
    const lista = [b({ id: "1" }), b({ id: "2", conta: "9" }), b({ id: "3", tipo: "fixo", id_cv: null }), b({ id: "4", ativo: false })];
    expect(semDadosBancarios(lista).map((x) => x.id)).toEqual(["1"]);
  });

  it("quem foi consultado há menos de uma semana não entra de novo; depois disso, sim", () => {
    const agora = new Date("2026-11-17T12:00:00Z").getTime();
    const lista = [b({ id: "1", banco_consultado_em: "2026-11-15T12:00:00Z" }), b({ id: "2", banco_consultado_em: "2026-11-01T12:00:00Z" })];
    expect(semDadosBancarios(lista, agora).map((x) => x.id)).toEqual(["2"]);
  });

  it("consulta cada tipo pelo cadastro certo e grava só o que veio", async () => {
    gravar.mockClear();
    const busca = vi.fn(async (recurso: string) => {
      if (recurso === "corretorCadastro") return resp({ corretor: [{ nome: "Fulano", documento: "52998224725", informacoes_bancarias: [{ banco: "Itaú", agencia: "0001", conta: "123", digito_conta: "4" }] }] });
      if (recurso === "usuarioAdmCadastro") return resp(null);
      return resp({ nome: "Imob", banco: "Bradesco", numero_agencia: "10", numero_conta: "55" });
    });
    const r = await completarDadosBancarios([b({ id: "c" }), b({ id: "u", tipo: "usuario" }), b({ id: "i", tipo: "imobiliaria", nome: "Imob" })], { busca: busca as never, pausaMs: 0 });
    expect(r).toMatchObject({ consultados: 3, atualizados: 2, semDados: 1, erros: 0, interrompido: false });
    expect(gravar).toHaveBeenCalledWith("c", expect.objectContaining({ banco: "Itaú", agencia: "0001", conta: "123-4" }));
    expect(busca.mock.calls.map((c) => c[0])).toEqual(["corretorCadastro", "usuarioAdmCadastro", "imobiliariaCadastro"]);
  });

  it("para quando o usuário pede e conta o erro de uma consulta sem interromper as outras", async () => {
    let n = 0;
    const busca = vi.fn(async () => {
      n++;
      if (n === 1) throw new Error("falhou");
      return resp(null);
    });
    const r = await completarDadosBancarios([b({ id: "1" }), b({ id: "2" }), b({ id: "3" })], { busca: busca as never, pausaMs: 0, parar: () => n >= 2 });
    expect(r).toMatchObject({ erros: 1, interrompido: true });
    expect(busca).toHaveBeenCalledTimes(2);
  });
});
