import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { novoPedido } from "@/lib/comissoes/sienge/filaSubstituicao";

const fila = vi.hoisted(() => ({ listarSubstituicoes: vi.fn(), tentarDeNovo: vi.fn(), gerarPedidosPendentes: vi.fn(), substituirAgora: vi.fn() }));
vi.mock("@/lib/comissoes/sienge/substituicao", () => fila);

import { SubstituicoesPRC } from "@/components/comissoes/os/SubstituicoesPRC";

const pedido = (n: number, beneficiario: string) => ({
  id: String(n),
  criado_em: "2026-12-10T10:00:00.000Z",
  ...novoPedido({ documentoPRC: `PRC2026-0000${n}-101`, billIdPRC: n * 10, documentoNF: `OS2026-0000${n}-101`, billIdNF: n * 10 + 1, numeroOS: `OS-2026-0000${n}`, beneficiario, valorCentavos: 100 }),
});

const montar = (documentosNF: string[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SubstituicoesPRC numeroOS="OS-2026-00003" documentosNF={documentosNF} />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("substituição da PRC no registro da OS", () => {
  it("mostra só os pedidos desta OS", async () => {
    fila.listarSubstituicoes.mockResolvedValue({ modo: "ligado", pedidos: [pedido(3, "Corretor desta OS"), pedido(4, "Corretor de outra OS")] });
    montar(["OS2026-00003-101"]);
    expect(await screen.findByText("Corretor desta OS")).toBeTruthy();
    expect(screen.queryByText("Corretor de outra OS")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pedir substituição" })).toBeNull();
  });

  it("pedido aguardando tem o botão Substituir agora, que manda o robô executar", async () => {
    fila.listarSubstituicoes.mockResolvedValue({ modo: "ligado", pedidos: [pedido(3, "Corretor desta OS")] });
    fila.substituirAgora.mockResolvedValue(undefined);
    montar(["OS2026-00003-101"]);
    fireEvent.click(await screen.findByRole("button", { name: "Substituir agora" }));
    await waitFor(() => expect(fila.substituirAgora).toHaveBeenCalledWith("3"));
  });

  it("se o robô não puder começar, mostra o motivo", async () => {
    fila.listarSubstituicoes.mockResolvedValue({ modo: "ligado", pedidos: [pedido(3, "Corretor desta OS")] });
    fila.substituirAgora.mockRejectedValue(new Error("O robô já está fazendo uma substituição."));
    montar(["OS2026-00003-101"]);
    fireEvent.click(await screen.findByRole("button", { name: "Substituir agora" }));
    expect(await screen.findByText(/Não foi possível substituir: O robô já está/)).toBeTruthy();
  });

  it("com o robô desligado não há botão para executar", async () => {
    fila.listarSubstituicoes.mockResolvedValue({ modo: "desligado", pedidos: [pedido(3, "Corretor desta OS")] });
    montar(["OS2026-00003-101"]);
    expect(await screen.findByText("Corretor desta OS")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Substituir agora" })).toBeNull();
  });

  it("NF sem pedido: oferece pedir a substituição só desta OS", async () => {
    fila.listarSubstituicoes.mockResolvedValue({ modo: "ligado", pedidos: [] });
    fila.gerarPedidosPendentes.mockResolvedValue(1);
    montar(["OS2026-00003-101"]);
    fireEvent.click(await screen.findByRole("button", { name: "Pedir substituição" }));
    await waitFor(() => expect(fila.gerarPedidosPendentes).toHaveBeenCalledWith("OS-2026-00003"));
  });
});
