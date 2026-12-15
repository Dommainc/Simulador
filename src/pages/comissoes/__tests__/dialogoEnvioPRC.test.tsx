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

const os = { id: "1", numero: "OS-2026-00003", venda_cv_id: "1242", regra_id: null, snapshot: {} } as never;
const titulo = { rota: "titulo", payload: { creditorId: 101, documentNumber: "PRC2026-00003-101", totalInvoiceAmount: 1500 }, credores: [{ nome: "Corretor Teste" }], pendencias: [] };

beforeEach(() => {
  vi.clearAllMocks();
  envio.diaParaOS.mockResolvedValue(10);
  envio.prepararEnvioOS.mockResolvedValue({ titulos: [titulo], bloqueios: [], jaEnviados: [], vencimento: "2026-11-10" });
  envio.enviarTituloSienge.mockResolvedValue({ documento: "PRC2026-00003-101", ok: true, mensagem: "Criado no Sienge (nº 9001)." });
  envio.registrarEstadoOS.mockResolvedValue(undefined);
});
afterEach(cleanup);

// Estes casos descrevem o fluxo com a PRC, hoje desligada: continuam valendo para quando ela voltar.
vi.mock("@/lib/comissoes/sienge/prc", () => ({ PRC_LIGADA: true }));

describe("envio da OS ao Sienge: cria a PRC, com confirmação", () => {
  it("prepara PRC, mostra o resumo e só envia depois de confirmar", async () => {
    render(<DialogoEnvioSienge os={os} onFechar={() => {}} />);
    expect(await screen.findByText("Enviar PRC ao Sienge · OS-2026-00003")).toBeTruthy();
    expect(envio.prepararEnvioOS).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tipo: "prc" }));
    expect(await screen.findByText("PRC2026-00003-101")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Enviar PRC ao Sienge/ }));
    expect(await screen.findByText(/Vou criar/)).toBeTruthy();
    expect(envio.enviarTituloSienge).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar e criar a PRC" }));
    await waitFor(() => expect(envio.enviarTituloSienge).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(envio.registrarEstadoOS).toHaveBeenCalledWith("OS-2026-00003", expect.objectContaining({ estado: "enviado" })));
    expect(fila.pedirSubstituicao).not.toHaveBeenCalled();
  });

  it("NF criada põe na fila a substituição da PRC da mesma pessoa", async () => {
    const nf = { ...titulo, payload: { ...titulo.payload, documentNumber: "OS2026-00003-101" } };
    envio.prepararEnvioOS.mockResolvedValue({ titulos: [nf], bloqueios: [], jaEnviados: [], vencimento: "2026-11-10" });
    envio.listarDocumentosEnviados.mockResolvedValue(new Set(["PRC2026-00003-101"]));
    envio.enviarTituloSienge.mockResolvedValue({ documento: "OS2026-00003-101", ok: true, mensagem: "Criado no Sienge (nº 9002)." });
    fila.pedirSubstituicao.mockResolvedValue(true);

    render(<DialogoEnvioSienge os={os} tipo="nf" onFechar={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: /Enviar NF ao Sienge/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar e criar a NF" }));

    await waitFor(() =>
      expect(fila.pedirSubstituicao).toHaveBeenCalledWith({
        documentoPRC: "PRC2026-00003-101",
        documentoNF: "OS2026-00003-101",
        numeroOS: "OS-2026-00003",
        beneficiario: "Corretor Teste",
        valorCentavos: 150000,
      }),
    );
  });
});
