import { beforeEach, describe, expect, it } from "vitest";
import { formularioVazio } from "../formulario";
import { lerRascunho, limparRascunho, salvarRascunho, temConteudo, type Rascunho } from "../rascunho";

const rascunho = (f = formularioVazio("comissao")): Rascunho => ({
  v: 1,
  salvoEm: 1_000_000,
  f,
  doCV: { cv: ["cliente"], calculados: ["desconto"] },
  pessoasCV: [],
  comissoesCV: [{ para: "UA", quem: 44 }],
  usarValoresCV: false,
  busca: null,
});

beforeEach(() => localStorage.clear());

describe("temConteudo", () => {
  it("formulário em branco não vale ser guardado", () => {
    expect(temConteudo(formularioVazio("comissao"))).toBe(false);
    expect(temConteudo({ ...formularioVazio("premio"), dataVenda: "2020-01-01" })).toBe(false);
  });
  it("qualquer campo preenchido ou beneficiário vale", () => {
    expect(temConteudo({ ...formularioVazio("comissao"), cliente: "Fulano" })).toBe(true);
    expect(temConteudo({ ...formularioVazio("comissao"), cliente: "   " })).toBe(false);
    expect(temConteudo({ ...formularioVazio("comissao"), pessoas: { diretor: [{} as never] } })).toBe(true);
  });
});

describe("rascunho no navegador", () => {
  it("guarda e devolve o que foi salvo, por usuário", () => {
    const r = rascunho({ ...formularioVazio("comissao"), cliente: "Fulano", empreendimento: "Liv Primavera" });
    salvarRascunho("ingrid@exemplo.com", r);
    expect(lerRascunho("ingrid@exemplo.com", 1_000_500)).toEqual(r);
    expect(lerRascunho("INGRID@exemplo.com ", 1_000_500)?.f.cliente).toBe("Fulano"); // e-mail normalizado
    expect(lerRascunho("yasmin@exemplo.com", 1_000_500)).toBeNull();
  });

  it("limpar remove só o do usuário", () => {
    salvarRascunho("a@x.com", rascunho());
    salvarRascunho("b@x.com", rascunho());
    limparRascunho("a@x.com");
    expect(lerRascunho("a@x.com", 1_000_500)).toBeNull();
    expect(lerRascunho("b@x.com", 1_000_500)).not.toBeNull();
  });

  it("rascunho com mais de 14 dias é ignorado", () => {
    salvarRascunho("a@x.com", rascunho());
    expect(lerRascunho("a@x.com", 1_000_000 + 13 * 24 * 3600 * 1000)).not.toBeNull();
    expect(lerRascunho("a@x.com", 1_000_000 + 15 * 24 * 3600 * 1000)).toBeNull();
  });

  it("conteúdo corrompido, de outra versão ou incompleto é ignorado em vez de quebrar a tela", () => {
    const chave = "dommapay:rascunho-os:v1:a@x.com";
    for (const ruim of ["{não é json", JSON.stringify({ v: 2 }), JSON.stringify({ v: 1, salvoEm: 1, f: null }), JSON.stringify({ v: 1, salvoEm: 1, f: { tipo: "comissao" } }), "null"]) {
      localStorage.setItem(chave, ruim);
      expect(lerRascunho("a@x.com", 2)).toBeNull();
    }
  });

  it("sem e-mail não lê nem grava", () => {
    salvarRascunho("", rascunho());
    expect(localStorage.length).toBe(0);
    expect(lerRascunho("")).toBeNull();
  });

  it("campos opcionais ausentes viram valores seguros", () => {
    localStorage.setItem("dommapay:rascunho-os:v1:a@x.com", JSON.stringify({ v: 1, salvoEm: 5, f: { ...formularioVazio("comissao") } }));
    const r = lerRascunho("a@x.com", 6);
    expect(r).toMatchObject({ doCV: { cv: [], calculados: [] }, pessoasCV: [], comissoesCV: [], usarValoresCV: true, busca: null });
  });
});
