import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { entradaExemplo } from "@/lib/comissoes/os/exemplo";
import { montarDadosOS } from "@/lib/comissoes/os/montar";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import Historico from "../Historico";

const emissao = vi.hoisted(() => ({ listarOS: vi.fn(), cancelarOS: vi.fn(), enviarPDF: vi.fn(), baixarPDFSalvo: vi.fn() }));
const pdf = vi.hoisted(() => ({ gerarArquivoPDF: vi.fn(), baixarArquivo: vi.fn(), nomeArquivoOS: vi.fn(() => "os.pdf") }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));

vi.mock("@/lib/comissoes/os/emissao", () => emissao);
vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (({ autorizacao: { email: "x@exemplo.com", perfil: "admin", tipo_padrao: "comissao" } }) as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/components/comissoes/os/baixarPDF", () => pdf);
vi.mock("sonner", () => ({ toast }));

const snapshot = montarDadosOS(entradaExemplo());
const base = {
  tipo: "comissao",
  venda_chave: snapshot.vendaChave,
  venda_cv_id: null,
  regra_id: "regra-liv",
  snapshot,
  criado_por: null,
  criado_em: "2026-11-12T13:00:00Z",
  cancelado_por: null,
  cancelado_em: null,
};
const salva = { ...base, id: "a", numero: "OS-2026-00002", status: "gerada", pdf_salvo: true, pdf_path: "2026/OS-2026-00002.pdf", motivo_cancelamento: null };
const semPDF = { ...base, id: "b", numero: "OS-2026-00003", status: "gerada", pdf_salvo: false, pdf_path: null, motivo_cancelamento: null };
const cancelada = { ...base, id: "c", numero: "OS-2026-00001", status: "cancelada", pdf_salvo: true, pdf_path: "x", motivo_cancelamento: "valor errado" };

function renderizar(props: Parameters<typeof Historico>[0] = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Historico {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// O menu do Radix abre com pointerdown; o jsdom não tem PointerEvent nem pointer capture.
if (typeof window.PointerEvent === "undefined") (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = MouseEvent as typeof MouseEvent;
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

/** Abre o menu Ações da OS e devolve o menu aberto. */
function abrirAcoes(numero: string): HTMLElement {
  fireEvent.pointerDown(screen.getByRole("button", { name: `Ações da ${numero}` }), { button: 0, ctrlKey: false, pointerType: "mouse" });
  return screen.getByRole("menu");
}

/** Escolhe uma ação do menu Ações da OS. */
function clicarAcao(numero: string, nome: RegExp) {
  fireEvent.click(within(abrirAcoes(numero)).getByRole("menuitem", { name: nome }));
}

beforeEach(() => {
  vi.clearAllMocks();
  emissao.listarOS.mockResolvedValue([semPDF, salva, cancelada]);
  emissao.baixarPDFSalvo.mockResolvedValue(new Blob(["%PDF salvo"]));
  pdf.gerarArquivoPDF.mockResolvedValue(new Blob(["%PDF regerado"]));
  emissao.enviarPDF.mockResolvedValue(undefined);
  emissao.cancelarOS.mockResolvedValue({ ...salva, status: "cancelada" });
});
afterEach(cleanup);

describe("registros de comissão (lista)", () => {
  it("lista as OS com venda, total e etapa", async () => {
    renderizar();
    expect(await screen.findByText("OS-2026-00002")).toBeTruthy();
    expect(screen.getAllByText("Liv Primavera · Bl Bloco 01 · Un 305")).toHaveLength(3);
    expect(screen.getAllByText(formatarBRL(snapshot.totalCentavos).replace(/\s/g, " "))).toHaveLength(3);
    expect(screen.getAllByText("A enviar").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Cancelada").length).toBeGreaterThan(0);
    expect(screen.getByText("Motivo: valor errado")).toBeTruthy();
    expect(screen.getByText("PDF não salvo")).toBeTruthy();
  });

  it("busca filtra pelo número", async () => {
    renderizar();
    await screen.findByText("OS-2026-00002");
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "00003" } });
    expect(screen.queryByText("OS-2026-00002")).toBeNull();
    expect(screen.getByText("OS-2026-00003")).toBeTruthy();
  });

  it("cada OS tem um menu Ações com abrir, baixar e cancelar (cancelada não tem cancelar)", async () => {
    renderizar();
    await screen.findByText("OS-2026-00002");
    const menu = abrirAcoes("OS-2026-00003");
    expect(within(menu).getByRole("menuitem", { name: /Abrir PDF/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /Baixar PDF/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /Reenviar PDF/ })).toBeTruthy();
    expect(within(menu).getByRole("menuitem", { name: /Cancelar OS/ })).toBeTruthy();
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    const cancelada = abrirAcoes("OS-2026-00001");
    expect(within(cancelada).queryByRole("menuitem", { name: /Cancelar OS/ })).toBeNull();
    fireEvent.keyDown(cancelada, { key: "Escape" });
  });

  it("baixa o PDF salvo, ou regera do snapshot quando não foi salvo", async () => {
    renderizar();
    await screen.findByText("OS-2026-00002");
    clicarAcao("OS-2026-00002", /Baixar PDF/);
    await waitFor(() => expect(emissao.baixarPDFSalvo).toHaveBeenCalledWith("2026/OS-2026-00002.pdf"));
    clicarAcao("OS-2026-00003", /Baixar PDF/);
    await waitFor(() => expect(pdf.gerarArquivoPDF).toHaveBeenCalledWith(snapshot, "OS-2026-00003"));
    expect(pdf.baixarArquivo).toHaveBeenCalledTimes(2);
  });

  it("reenvia o PDF que não foi salvo", async () => {
    renderizar();
    await screen.findByText("OS-2026-00003");
    clicarAcao("OS-2026-00003", /Reenviar PDF/);
    await waitFor(() => expect(emissao.enviarPDF).toHaveBeenCalledTimes(1));
    expect(emissao.enviarPDF.mock.calls[0][0].id).toBe("b");
  });

  it("o botão Abrir leva ao registro da OS", async () => {
    const onAbrir = vi.fn();
    renderizar({ onAbrir });
    await screen.findByText("OS-2026-00002");
    fireEvent.click(screen.getByRole("button", { name: "Abrir a OS-2026-00002" }));
    expect(onAbrir).toHaveBeenCalledWith("a");
  });

  it("a caixa do ID da reserva começa a comissão ou o prêmio pela reserva", async () => {
    const onBuscarReserva = vi.fn();
    renderizar({ onBuscarReserva });
    await screen.findByText("OS-2026-00002");
    const botao = screen.getByRole("button", { name: /Buscar/ });
    expect((botao as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/ID da reserva para puxar/), { target: { value: " 1230 " } });
    fireEvent.click(botao);
    fireEvent.click(screen.getByRole("button", { name: "Prêmio" }));
    fireEvent.submit(screen.getByLabelText(/ID da reserva para puxar/).closest("form") as HTMLFormElement);
    expect(onBuscarReserva.mock.calls).toEqual([["1230", "comissao"], ["1230", "premio"]]);
  });

  it("sem quem lança, não há caixa de reserva", async () => {
    renderizar();
    await screen.findByText("OS-2026-00002");
    expect(screen.queryByLabelText(/ID da reserva para puxar/)).toBeNull();
  });

  it("mostra a reserva de cada OS e a busca encontra pela reserva", async () => {
    emissao.listarOS.mockResolvedValue([{ ...salva, venda_cv_id: "1230" }, semPDF]);
    renderizar();
    expect(await screen.findByText("Reserva 1230")).toBeTruthy();
    expect(screen.getByText("Sem reserva")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar"), { target: { value: "1230" } });
    expect(screen.queryByText("OS-2026-00003")).toBeNull();
    expect(screen.getByText("OS-2026-00002")).toBeTruthy();
  });

  it("o filtro por etapa mostra só as canceladas", async () => {
    renderizar();
    await screen.findByText("OS-2026-00002");
    fireEvent.click(screen.getByRole("button", { name: /Canceladas/ }));
    expect(screen.queryByText("OS-2026-00002")).toBeNull();
    expect(screen.getByText("OS-2026-00001")).toBeTruthy();
  });

  it("cancela com motivo pelo menu Ações", async () => {
    renderizar();
    await screen.findByText("OS-2026-00002");
    clicarAcao("OS-2026-00002", /Cancelar OS/);
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Motivo do cancelamento"), { target: { value: "duplicada" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar OS" }));
    await waitFor(() => expect(emissao.cancelarOS).toHaveBeenCalledWith("a", "duplicada"));
  });
});
