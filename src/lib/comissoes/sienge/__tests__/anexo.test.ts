import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  registros: new Map<string, string>(),
  invoke: vi.fn(),
  baixar: vi.fn(),
}));

vi.mock("@/lib/comissoes/banco", () => ({
  banco: {
    from: () => ({
      select: () => ({
        eq: (_c: string, chave: string) => ({ maybeSingle: async () => ({ data: estado.registros.has(chave) ? { chave } : null, error: null }) }),
      }),
      upsert: async (l: { chave: string; valor: string }) => {
        estado.registros.set(l.chave, l.valor);
        return { error: null };
      },
    }),
    functions: { invoke: estado.invoke },
  },
}));
vi.mock("@/lib/comissoes/os/emissao", () => ({
  baixarPDFSalvo: estado.baixar,
  caminhoPDF: (numero: string) => `2026/${numero}.pdf`,
}));

import { anexarOSNoTitulo, numeroDaOSdoDocumento } from "../anexo";

beforeEach(() => {
  estado.registros.clear();
  estado.invoke.mockReset();
  estado.baixar.mockReset();
  estado.baixar.mockResolvedValue(new Blob(["%PDF-1.4"], { type: "application/pdf" }));
});

describe("anexo da OS no título", () => {
  it("tira o número da OS do documento da PRC e da NF", () => {
    expect(numeroDaOSdoDocumento("PRC2026-00003-101")).toBe("OS-2026-00003");
    expect(numeroDaOSdoDocumento("OS2026-00003-205")).toBe("OS-2026-00003");
    expect(numeroDaOSdoDocumento("XYZ")).toBeNull();
  });

  it("envia o PDF salvo ao título e registra o anexo", async () => {
    estado.invoke.mockResolvedValue({ data: { status: 201, resposta: null }, error: null });
    const r = await anexarOSNoTitulo(777, "OS-2026-00003", "PRC2026-00003-101");
    expect(r.ok).toBe(true);
    expect(estado.baixar).toHaveBeenCalledWith("2026/OS-2026-00003.pdf");
    const [, corpo] = estado.invoke.mock.calls[0] as [string, { body: { recurso: string; billId: number; base64: string } }];
    expect(corpo.body).toMatchObject({ recurso: "anexarTitulo", billId: 777, nomeArquivo: "OS-2026-00003.pdf", tipo: "application/pdf" });
    expect(Buffer.from(corpo.body.base64, "base64").toString()).toBe("%PDF-1.4");
    expect(estado.registros.has("sienge_anexo_PRC2026-00003-101")).toBe(true);
  });

  it("não reanexa quando já foi anexado", async () => {
    estado.registros.set("sienge_anexo_PRC2026-00003-101", "{}");
    const r = await anexarOSNoTitulo(777, "OS-2026-00003", "PRC2026-00003-101");
    expect(r.ok).toBe(true);
    expect(estado.invoke).not.toHaveBeenCalled();
  });

  it("se o Sienge recusar, informa o motivo e não registra", async () => {
    estado.invoke.mockResolvedValue({ data: { status: 400, resposta: { message: "Arquivo recusado" } }, error: null });
    const r = await anexarOSNoTitulo(777, "OS-2026-00003", "PRC2026-00003-101");
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/HTTP 400.*Arquivo recusado/);
    expect(estado.registros.has("sienge_anexo_PRC2026-00003-101")).toBe(false);
  });

  it("sem o PDF salvo, não envia nada e explica", async () => {
    estado.baixar.mockRejectedValue(new Error("não encontrado"));
    const r = await anexarOSNoTitulo(777, "OS-2026-00003", "PRC2026-00003-101");
    expect(r.ok).toBe(false);
    expect(r.mensagem).toMatch(/não achei o PDF/);
    expect(estado.invoke).not.toHaveBeenCalled();
  });
});
