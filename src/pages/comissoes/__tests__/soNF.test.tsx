import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const envio = vi.hoisted(() => ({
  diaParaOS: vi.fn(),
  prepararEnvioOS: vi.fn(),
  enviarTituloSienge: vi.fn(),
  registrarEstadoOS: vi.fn(),
  listarDocumentosEnviados: vi.fn(),
}));
vi.mock("@/lib/comissoes/sienge/envioOS", () => envio);
const fila = vi.hoisted(() => ({ pedirSubstituicao: vi.fn() }));
vi.mock("@/lib/comissoes/sienge/substituicao", () => fila);

import { DialogoEnvioSienge } from "@/components/comissoes/os/DialogoEnvioSienge";
import { PRC_LIGADA } from "@/lib/comissoes/sienge/prc";
import { etapaDaLinha } from "@/lib/comissoes/sienge/titulos";

const os = { id: "1", numero: "OS-2026-00003", venda_cv_id: "1242", regra_id: null, snapshot: {} } as never;
const nf = { rota: "titulo", payload: { creditorId: 101, documentNumber: "OS2026-00003-101", totalInvoiceAmount: 1500 }, credores: [{ nome: "Corretor Teste" }], pendencias: [] };

beforeEach(() => {
  vi.clearAllMocks();
  envio.diaParaOS.mockResolvedValue(10);
  envio.prepararEnvioOS.mockResolvedValue({ titulos: [nf], bloqueios: [], jaEnviados: [], vencimento: "2026-11-10" });
  envio.listarDocumentosEnviados.mockResolvedValue(new Set<string>());
  envio.enviarTituloSienge.mockResolvedValue({ documento: "OS2026-00003-101", ok: true, mensagem: "Criado no Sienge (nº 9002)." });
});
afterEach(cleanup);

async function confirmarEnvio() {
  fireEvent.click(await screen.findByRole("button", { name: /Enviar NF ao Sienge/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Confirmar e criar a NF" }));
  await waitFor(() => expect(envio.enviarTituloSienge).toHaveBeenCalledTimes(1));
}

describe("só NF: a PRC está desligada", () => {
  it("a chave está desligada", () => {
    expect(PRC_LIGADA).toBe(false);
  });

  it("o envio da OS cria a NF, sem exigir PRC e sem pedir substituição", async () => {
    render(<DialogoEnvioSienge os={os} onFechar={() => {}} />);
    expect(await screen.findByText("Enviar NF ao Sienge · OS-2026-00003")).toBeTruthy();
    expect(envio.prepararEnvioOS).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tipo: "nf" }));
    expect(screen.queryByText(/PRC/)).toBeNull();

    await confirmarEnvio();
    expect(fila.pedirSubstituicao).not.toHaveBeenCalled();
  });

  it("OS antiga que já tem PRC no Sienge ainda pede a substituição, para não ficar em duplicidade", async () => {
    envio.listarDocumentosEnviados.mockResolvedValue(new Set(["PRC2026-00003-101"]));
    fila.pedirSubstituicao.mockResolvedValue(true);
    render(<DialogoEnvioSienge os={os} onFechar={() => {}} />);

    await confirmarEnvio();
    await waitFor(() => expect(fila.pedirSubstituicao).toHaveBeenCalledWith(expect.objectContaining({ documentoPRC: "PRC2026-00003-101", documentoNF: "OS2026-00003-101" })));
  });

  it("o envio de uma PRC é recusado antes de falar com o Sienge", async () => {
    const real = await vi.importActual<typeof import("@/lib/comissoes/sienge/envioOS")>("@/lib/comissoes/sienge/envioOS");
    const r = await real.enviarTituloSienge({ payload: { documentNumber: "PRC2026-00003-101" } } as never);
    expect(r).toEqual({ documento: "PRC2026-00003-101", ok: false, mensagem: "A PRC está desligada: o sistema lança só a NF." });
  });

  it("OS gerada fica aguardando a NF", () => {
    expect(etapaDaLinha({ prc: false, nf: false, paga: false })).toEqual({ etapa: "prevista", andamento: "OS gerada, aguardando a NF" });
  });
});
