import { describe, expect, it } from "vitest";
import { classificarErroRede, combina, dataReferenciaValida, referenciaValida, lerEnvelope, limitarPaginas, limparSegredo, normalizarCodigo, normalizarTexto, RECURSOS } from "../../../../../supabase/functions/_shared/comissoes/cvFiltro";

const reserva = { idreserva: 4821, empreendimento: "Seleto Primavera", bloco: "Bloco 01", unidade: "0305" };

describe("normalização", () => {
  it("ignora acento, caixa e pontuação", () => {
    expect(normalizarTexto("  Seleto  PRIMAVÉRA. ")).toBe("seleto primavera");
  });
  it("código de bloco/unidade ignora prefixo e zeros à esquerda", () => {
    expect(normalizarCodigo("Bloco 01")).toBe("1");
    expect(normalizarCodigo("bl 1")).toBe("1");
    expect(normalizarCodigo("0305")).toBe("305");
    expect(normalizarCodigo("Unidade 305")).toBe("305");
    expect(normalizarCodigo("Torre A")).toBe("a");
  });
});

describe("combina", () => {
  it("encontra por número da reserva (comparando como texto)", () => {
    expect(combina(reserva, [{ campo: "idreserva", valor: "4821" }])).toBe(true);
    expect(combina(reserva, [{ campo: "idreserva", valor: "4822" }])).toBe(false);
  });

  it("encontra por empreendimento (contém) + bloco + unidade (código)", () => {
    const cond = [
      { campo: "empreendimento", valor: "primavera", modo: "contem" as const },
      { campo: "bloco", valor: "1", modo: "codigo" as const },
      { campo: "unidade", valor: "305", modo: "codigo" as const },
    ];
    expect(combina(reserva, cond)).toBe(true);
    expect(combina({ ...reserva, unidade: "306" }, cond)).toBe(false);
    expect(combina({ ...reserva, empreendimento: "Outro" }, cond)).toBe(false);
  });

  it("modo 'em': o campo precisa ser um dos valores da lista", () => {
    const u = { idusuario: 12, usuario: "x" };
    expect(combina(u, [{ campo: "idusuario", valor: "11, 12,13", modo: "em" }])).toBe(true);
    expect(combina(u, [{ campo: "idusuario", valor: "1,2", modo: "em" }])).toBe(false);
    expect(combina({ idusuario: "" }, [{ campo: "idusuario", valor: ",", modo: "em" }])).toBe(false);
  });

  it("sem condição preenchida nunca combina", () => {
    expect(combina(reserva, [])).toBe(false);
    expect(combina(reserva, [{ campo: "idreserva", valor: "  " }])).toBe(false);
  });
});

describe("limparSegredo", () => {
  it("remove espaço, quebra de linha e aspas coladas junto", () => {
    expect(limparSegredo("abc123\n")).toEqual({ valor: "abc123", valido: true });
    expect(limparSegredo("  abc123  ")).toEqual({ valor: "abc123", valido: true });
    expect(limparSegredo('"abc123"')).toEqual({ valor: "abc123", valido: true });
    expect(limparSegredo("pessoa@exemplo.com\r\n").valido).toBe(true);
  });
  it("recusa vazio, espaço no meio e caracteres fora do ASCII", () => {
    expect(limparSegredo("").valido).toBe(false);
    expect(limparSegredo(undefined).valido).toBe(false);
    expect(limparSegredo("abc 123").valido).toBe(false);
    expect(limparSegredo("abc\n123").valido).toBe(false);
    expect(limparSegredo("açaí").valido).toBe(false);
  });
});

describe("classificarErroRede", () => {
  it("reconhece endereço inexistente (DNS) nas mensagens do Deno e do Node", () => {
    const deno = "error sending request for url (https://x.cvcrm.com.br/api): client error (Connect): dns error: failed to lookup address information: Name or service not known";
    expect(classificarErroRede("TypeError", deno)).toBe("dns");
    expect(classificarErroRede("Error", "getaddrinfo ENOTFOUND x.cvcrm.com.br")).toBe("dns");
  });
  it("reconhece falta de permissão para abrir conexão direta", () => {
    expect(classificarErroRede("NotCapable", "x")).toBe("sem_permissao");
    expect(classificarErroRede("Error", "Requires net access to x:443, run again with the --allow-net flag")).toBe("sem_permissao");
  });
  it("o resto é 'outro' (não troca de método por causa disso)", () => {
    expect(classificarErroRede("Error", "tempo esgotado")).toBe("outro");
    expect(classificarErroRede("ConnectionRefused", "Connection refused (os error 111)")).toBe("outro");
  });
});

describe("envelope e limites", () => {
  it("lê o envelope do CVDW", () => {
    expect(lerEnvelope({ pagina: 1, total_de_paginas: 3, dados: [{ a: 1 }] })).toEqual({ linhas: [{ a: 1 }], totalPaginas: 3 });
    expect(lerEnvelope({ erro: "x" })).toBeNull();
    expect(lerEnvelope("Too many requests")).toBeNull();
  });
  it("limita as páginas lidas", () => {
    expect(limitarPaginas(undefined)).toBe(8);
    expect(limitarPaginas(50)).toBe(12);
    expect(limitarPaginas(3)).toBe(3);
  });
  it("só permite recursos de leitura conhecidos", () => {
    expect(Object.keys(RECURSOS).sort()).toEqual(["comissoesReserva", "condicoes", "corretores", "imobiliarias", "reservas", "unidades", "usuariosAdm"]);
    expect(RECURSOS.condicoes).toBe("/reservas/condicoes");
  });
  it("a_partir_referencia só aceita inteiro positivo", () => {
    expect(referenciaValida("1224")).toBe(1224);
    expect(referenciaValida(7)).toBe(7);
    for (const ruim of ["0", -3, "12.5", "abc", "", null, undefined, "1; drop"]) expect(referenciaValida(ruim)).toBeNull();
  });
  it("só aceita datas de referência no formato do CV", () => {
    expect(dataReferenciaValida("2026-09-30")).toBe("2026-09-30");
    expect(dataReferenciaValida(" 2026-09-30 10:15:26 ")).toBe("2026-09-30 10:15:26");
    for (const ruim of ["30/09/2026", "2026-09-30; drop", "", undefined, null]) expect(dataReferenciaValida(ruim)).toBeNull();
  });
});
