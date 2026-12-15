import { describe, expect, it, vi } from "vitest";
import { caminhoPDF } from "../emissao";
import { entradaExemplo } from "../exemplo";
import { gerarOS, type DepsGeracao } from "../gerar";
import { montarDadosOS } from "../montar";

vi.mock("@/lib/comissoes/banco", () => ({ banco: {} }));

const dados = montarDadosOS(entradaExemplo());
const osEmitida = { id: "os-1", numero: "OS-2026-00007", pdf_salvo: false } as never;

function deps(sobrescrever: Partial<DepsGeracao> = {}) {
  const ordem: string[] = [];
  const d: DepsGeracao = {
    cancelar: vi.fn(async () => void ordem.push("cancelar")),
    emitir: vi.fn(async () => (ordem.push("emitir"), osEmitida)),
    gerarPDF: vi.fn(async () => (ordem.push("pdf"), new Blob(["%PDF"]))),
    enviar: vi.fn(async () => void ordem.push("enviar")),
    baixar: vi.fn(() => void ordem.push("baixar")),
    nomeArquivo: vi.fn((_d, n) => `${n}.pdf`),
    ...sobrescrever,
  };
  return { d, ordem };
}

describe("gerarOS", () => {
  it("emite, gera o PDF com o número, baixa e envia ao Storage", async () => {
    const { d, ordem } = deps();
    const r = await gerarOS(d, { dados, regraId: "regra-liv" });
    expect(ordem).toEqual(["emitir", "pdf", "baixar", "enviar"]);
    expect(d.emitir).toHaveBeenCalledWith(dados, "regra-liv");
    expect(d.gerarPDF).toHaveBeenCalledWith(dados, "OS-2026-00007");
    expect(d.baixar).toHaveBeenCalledWith(expect.any(Blob), "OS-2026-00007.pdf");
    expect(r.pdfSalvo).toBe(true);
    expect(r.os.pdf_salvo).toBe(true);
  });

  it("cancela a OS anterior antes de emitir a substituta", async () => {
    const { d, ordem } = deps();
    await gerarOS(d, { dados, regraId: null, substituir: { id: "os-antiga", motivo: "valor corrigido" } });
    expect(d.cancelar).toHaveBeenCalledWith("os-antiga", "valor corrigido");
    expect(ordem[0]).toBe("cancelar");
  });

  it("se o envio ao Storage falhar, a OS vale e o PDF já foi baixado", async () => {
    const erro = new Error("storage fora do ar");
    const { d } = deps({ enviar: vi.fn(async () => Promise.reject(erro)) });
    const r = await gerarOS(d, { dados, regraId: null });
    expect(d.baixar).toHaveBeenCalledTimes(1);
    expect(r.pdfSalvo).toBe(false);
    expect(r.erroEnvio).toBe(erro);
  });

  it("se a emissão falhar (ex.: duplicada), não gera nem baixa nada", async () => {
    const { d } = deps({ emitir: vi.fn(async () => Promise.reject({ code: "23505" })) });
    await expect(gerarOS(d, { dados, regraId: null })).rejects.toEqual({ code: "23505" });
    expect(d.gerarPDF).not.toHaveBeenCalled();
    expect(d.baixar).not.toHaveBeenCalled();
  });
});

describe("caminhoPDF", () => {
  it("organiza por ano", () => {
    expect(caminhoPDF("OS-2026-00007")).toBe("2026/OS-2026-00007.pdf");
  });
});
