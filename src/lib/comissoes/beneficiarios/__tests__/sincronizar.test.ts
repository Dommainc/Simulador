import { describe, expect, it, vi } from "vitest";

const upsert = vi.hoisted(() => vi.fn(async (_linhas: unknown, _opcoes?: unknown) => ({ error: null })));
vi.mock("@/lib/comissoes/banco", () => ({ banco: { from: () => ({ upsert }), functions: { invoke: vi.fn() } } }));

import { cadastroDaLinha, sincronizarComCV } from "../sincronizar";

describe("sincronização com o CV", () => {
  it("lê id, nome, documento e situação de cada tipo de cadastro", () => {
    expect(cadastroDaLinha("corretores", { idcorretor: 341, nome: " Corretor Um ", documento: "529.982.247-25", ativo: "S" })).toMatchObject({
      tipo: "corretor",
      id_cv: "341",
      nome: "Corretor Um",
      documento: "529.982.247-25",
      ativo: true,
    });
    expect(cadastroDaLinha("usuariosAdm", { idusuario: 11, usuario: "Gerente", perfil: "Gerente Domma" })).toMatchObject({ tipo: "usuario", id_cv: "11", nome: "Gerente", documento: "" });
    expect(cadastroDaLinha("imobiliarias", { idimobiliaria: 77, nome: "Imob", cnpj: "11222333000181", situacao: "Inativa" })).toMatchObject({
      tipo: "imobiliaria",
      documento: "11222333000181",
      ativo: false,
    });
    expect(cadastroDaLinha("corretores", { nome: "Sem id" })).toBeNull();
  });

  it("usa o código interno do CV como código do Sienge (é o mesmo ID do credor)", () => {
    expect(cadastroDaLinha("corretores", { idcorretor: 341, nome: "Corretor Um", codigointerno: "4567" })).toMatchObject({ codigo_sienge: 4567 });
    expect(cadastroDaLinha("usuariosAdm", { idusuario: 137, usuario: "Carolina", codigointerno: " 812 " })).toMatchObject({ codigo_sienge: 812 });
  });

  it("não inventa código do Sienge quando o CV não traz o código interno (nem grava o campo)", () => {
    expect(cadastroDaLinha("corretores", { idcorretor: 341, nome: "Corretor Um" })).not.toHaveProperty("codigo_sienge");
    expect(cadastroDaLinha("corretores", { idcorretor: 341, nome: "Corretor Um", codigointerno: "abc" })).not.toHaveProperty("codigo_sienge");
    expect(cadastroDaLinha("corretores", { idcorretor: 341, nome: "Corretor Um", codigointerno: "0" })).not.toHaveProperty("codigo_sienge");
  });

  it("lê os dados bancários quando a lista do CV os traz", () => {
    const c = cadastroDaLinha("corretores", { idcorretor: 341, nome: "Corretor Um", documento: "52998224725", banco: "Itaú", numero_agencia: "0001", numero_conta: "1234", digito_conta: "5", nome_favorecido: "Corretor Um" });
    expect(c).toMatchObject({ banco: "Itaú", agencia: "0001", conta: "1234-5", titular: "Corretor Um" });
  });

  it("grava só as colunas que o CV trouxe, para não apagar dados já cadastrados", async () => {
    upsert.mockClear();
    const listar = vi.fn(async (recurso: string) => ({
      linhas: recurso === "corretores" ? [{ idcorretor: 1, nome: "Com banco", banco: "Itaú", numero_conta: "99" }, { idcorretor: 2, nome: "Sem banco" }] : [],
      totalPaginas: 1,
    }));
    await sincronizarComCV(() => {}, listar as never);
    const enviados = upsert.mock.calls.flatMap((c) => c[0] as Record<string, unknown>[]);
    expect(enviados.find((l) => l.id_cv === "1")).toMatchObject({ banco: "Itaú", conta: "99" });
    const sem = enviados.find((l) => l.id_cv === "2")!;
    expect("banco" in sem || "conta" in sem).toBe(false);
  });

  it("lê todas as páginas e grava sem a coluna Pix (e sem documento quando o CV não traz)", async () => {
    upsert.mockClear();
    const listar = vi.fn(async (recurso: string, pagina: number) => ({
      linhas: recurso === "corretores" ? [{ idcorretor: pagina, nome: `Corretor ${pagina}`, documento: pagina === 1 ? "111" : "" }] : [],
      totalPaginas: recurso === "corretores" ? 2 : 1,
    }));
    const r = await sincronizarComCV(() => {}, listar as never);
    expect(r).toMatchObject({ total: 2, porTipo: { corretor: 2 }, erros: [] });
    const enviados = upsert.mock.calls.flatMap((c) => c[0] as Record<string, unknown>[]);
    expect(enviados).toHaveLength(2);
    expect(enviados.every((l) => !("pix" in l))).toBe(true);
    expect(enviados.find((l) => l.id_cv === "1")).toHaveProperty("documento", "111");
    expect(enviados.find((l) => l.id_cv === "2")).not.toHaveProperty("documento");
  });

  it("uma etapa com erro não impede as outras e o erro é informado", async () => {
    const listar = vi.fn(async (recurso: string) => {
      if (recurso === "usuariosAdm") throw new Error("CV recusou");
      return { linhas: [], totalPaginas: 1 };
    });
    const r = await sincronizarComCV(() => {}, listar as never);
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0]).toMatch(/usuários administrativos: CV recusou/);
    expect(listar).toHaveBeenCalledTimes(3);
  });
});
