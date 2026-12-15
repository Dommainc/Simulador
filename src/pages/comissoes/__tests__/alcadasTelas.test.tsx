import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import AprovarComissoes from "../AprovarComissoes";
import APagar from "../APagar";

const m = vi.hoisted(() => ({ listarAprovacoes: vi.fn(), decidirAprovacao: vi.fn(), listarAPagar: vi.fn(), gerarTituloDoLote: vi.fn() }));
vi.mock("@/lib/comissoes/aprovacao/cliente", () => ({
  CHAVE_CONSULTA_APROVACOES: ["comissoes-aprovacoes"],
  listarAprovacoes: m.listarAprovacoes,
  decidirAprovacao: m.decidirAprovacao,
  salvarAprovadores: vi.fn(),
}));
vi.mock("@/lib/comissoes/sienge/lote", () => ({ listarAPagar: m.listarAPagar, gerarTituloDoLote: m.gerarTituloDoLote }));
vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => ({ enviar: true }) }));
vi.mock("@/components/comissoes/AvisoModoTeste", () => ({ AvisoModoTeste: () => null }));

const item = {
  osId: "os-1",
  numero: "OS-2026-00009",
  criadoEm: "2026-12-10",
  cliente: "TESTE Cliente 1",
  empreendimento: "Prime Caxias",
  unidade: "Un 101",
  corretor: "Carlos",
  gerente: "Joana",
  totalCentavos: 300000,
  beneficiarios: [{ nome: "Carlos", rotulo: "Corretor", valorCentavos: 300000 }],
  decisoes: [],
  estado: { situacao: "aguardando", nivel: 1 },
  possoDecidir: true,
};

const venda = (n: number) => ({ documento: `OS2026-0000${n}-101`, numeroOS: `OS-2026-0000${n}`, cliente: "", unidade: `Un 10${n}`, papel: "Corretor", valorCentavos: 300000, temPRC: false });
const grupo = { chave: "g1", beneficiario: "Carlos", empreendimento: "Prime Caxias", empresa: "MAD", vendas: [1, 2, 3].map(venda), totalCentavos: 900000, base: {} };

const montar = (tela: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{tela}</MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.listarAprovacoes.mockResolvedValue({ emTeste: true, podeConfigurar: true, aprovadores: { backoffice: "", admin: "" }, itens: [item] });
  m.decidirAprovacao.mockResolvedValue({});
  m.listarAPagar.mockResolvedValue({ grupos: [grupo], bloqueios: [], aguardandoAprovacao: 2, vencimento: "2027-01-10" });
  m.gerarTituloDoLote.mockResolvedValue({ documento: "LT2026-00001-101", ok: true, mensagem: "Título criado." });
});
afterEach(cleanup);

describe("tela Aprovar comissões", () => {
  it("mostra a venda, as três etapas e aprova com um clique", async () => {
    montar(<AprovarComissoes />);
    expect(await screen.findByText("TESTE Cliente 1")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Etapas da aprovação" }).children).toHaveLength(3);
    expect(screen.getByRole("form", { name: "Quem aprova" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aprovar a OS-2026-00009" }));
    await waitFor(() => expect(m.decidirAprovacao).toHaveBeenCalledWith("os-1", "aprovada", undefined));
  });

  it("reprovar pede o motivo", async () => {
    montar(<AprovarComissoes />);
    fireEvent.click(await screen.findByRole("button", { name: "Reprovar a OS-2026-00009" }));
    fireEvent.change(screen.getByLabelText("Motivo da reprovação"), { target: { value: "Percentual errado" } });
    fireEvent.click(screen.getByRole("button", { name: "Reprovar" }));
    await waitFor(() => expect(m.decidirAprovacao).toHaveBeenCalledWith("os-1", "reprovada", "Percentual errado"));
  });
});

describe("tela A pagar", () => {
  it("mostra uma linha com a soma e só gera o título depois de confirmar", async () => {
    montar(<APagar />);
    const linha = await screen.findByRole("row", { name: "Carlos em Prime Caxias" });
    expect(linha.textContent).toContain("9.000,00");
    expect(screen.getByText("2 vendas aguardam aprovação")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Gerar título" }));
    expect(m.gerarTituloDoLote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(m.gerarTituloDoLote).toHaveBeenCalledWith(grupo, "2027-01-10"));
    expect(await screen.findByText(/Título criado\./)).toBeTruthy();
  });
});
