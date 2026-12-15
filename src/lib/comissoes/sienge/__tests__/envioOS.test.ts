import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({
  configuracoes: [] as { chave: string; valor: string }[],
  invoke: vi.fn(),
  upserts: [] as unknown[],
}));

vi.mock("@/lib/comissoes/banco", () => ({
  banco: {
    functions: { invoke: banco.invoke },
    from: () => ({
      select: () => ({
        eq: (_c: string, v: string) => ({ maybeSingle: () => Promise.resolve({ data: banco.configuracoes.find((l) => l.chave === v) ?? null, error: null }) }),
      }),
      upsert: (l: unknown) => {
        banco.upserts.push(l);
        return Promise.resolve({ error: null });
      },
    }),
  },
}));

import { enviarTituloSienge } from "../envioOS";
import type { EnvioPlanejado } from "@/lib/comissoes/cienge/tipos";

const titulo = (doc: string): EnvioPlanejado => ({
  rota: "titulo",
  metodo: "POST",
  caminho: "/bills",
  empresaPagadora: { tipo: "MAD", codigo: 15 },
  credores: [{ papel: "corretor", rotulo: "Corretor", nome: "Corretor Teste", codigoSienge: 2760, documento: "16584008797", valorCentavos: 540003 } as never],
  payload: { debtorId: 15, creditorId: 2760, documentNumber: doc, totalInvoiceAmount: 5400.03, installmentsNumber: 1, indexId: 0 },
  pendencias: [],
});

beforeEach(() => {
  banco.configuracoes = [];
  banco.upserts = [];
  banco.invoke.mockReset();
});

describe("enviar um título ao Sienge", () => {
  it("registra o envio quando o Sienge cria o título", async () => {
    banco.invoke.mockResolvedValue({ data: { status: 201, resposta: { id: 9001 } }, error: null });
    const r = await enviarTituloSienge(titulo("OS-2026-00001-corretor-16584008797"));
    expect(r).toMatchObject({ ok: true, documento: "OS-2026-00001-corretor-16584008797" });
    expect(r.mensagem).toMatch(/nº 9001/);
    expect(banco.invoke).toHaveBeenCalledWith("sienge-proxy", expect.objectContaining({ body: expect.objectContaining({ recurso: "criarTitulo" }) }));
    expect(banco.upserts[0]).toMatchObject({ chave: "sienge_titulo_OS-2026-00001-corretor-16584008797" });
  });

  it("não reenvia um título que já foi enviado", async () => {
    banco.configuracoes = [{ chave: "sienge_titulo_OS-2026-00001-corretor-16584008797", valor: "{}" }];
    const r = await enviarTituloSienge(titulo("OS-2026-00001-corretor-16584008797"));
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/não reenviei/);
    expect(banco.invoke).not.toHaveBeenCalled();
  });

  it("mostra a recusa do Sienge e não registra nada", async () => {
    banco.invoke.mockResolvedValue({ data: { status: 400, resposta: { message: "creditorId não existe" } }, error: null });
    const r = await enviarTituloSienge(titulo("OS-2026-00002-corretor-16584008797"));
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/recusou \(HTTP 400\).*creditorId não existe/);
    expect(banco.upserts).toEqual([]);
  });

  it("mostra a mensagem da função quando ela falha (ex.: sem permissão)", async () => {
    banco.invoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ mensagem: "Só administradores." }) } } });
    const r = await enviarTituloSienge(titulo("OS-2026-00003-corretor-16584008797"));
    expect(r.ok).toBe(false);
    expect(r.mensagem).toBe("Só administradores.");
  });
});
