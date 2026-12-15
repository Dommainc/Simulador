import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const lote = vi.hoisted(() => ({ listarPendentesNF: vi.fn(), criarLoteNF: vi.fn() }));
vi.mock("@/lib/comissoes/sienge/loteNF", () => lote);
const sub = vi.hoisted(() => ({ listarSubstituicoes: vi.fn(), tentarDeNovo: vi.fn(), gerarPedidosPendentes: vi.fn() }));
vi.mock("@/lib/comissoes/sienge/substituicao", () => sub);

import LoteNF from "../LoteNF";

const linha = (extra: Record<string, unknown>) => ({
  chave: "OS2026-00003-101",
  documentoPRC: "PRC2026-00003-101",
  numeroOS: "OS-2026-00003",
  empreendimento: "Liv Primavera",
  unidade: "01 · 305",
  beneficiario: "Corretor Um",
  papel: "Corretor",
  empresa: "MAD",
  valorCentavos: 150000,
  vencimento: "2026-11-10",
  planejado: {},
  ...extra,
});

const dados = {
  linhas: [
    linha({}),
    linha({ chave: "OS2026-00004-205", documentoPRC: "PRC2026-00004-205", numeroOS: "OS-2026-00004", empreendimento: "Liv Aurora", beneficiario: "Imobiliária Dois", papel: "Imobiliária", empresa: "SPE", valorCentavos: 300000 }),
  ],
  bloqueios: [{ numeroOS: "OS-2026-00005", mensagens: ["Fulano (Corretor): não tem código de credor do Sienge cadastrado."] }],
};

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <LoteNF />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  lote.listarPendentesNF.mockResolvedValue(dados);
  sub.listarSubstituicoes.mockResolvedValue({ pedidos: [], modo: "ligado" });
  sub.tentarDeNovo.mockResolvedValue(undefined);
  sub.gerarPedidosPendentes.mockResolvedValue(0);
  lote.criarLoteNF.mockImplementation(async (alvo: { chave: string }[], progresso?: (r: unknown[]) => void) => {
    const r = alvo.map((l) => ({ chave: l.chave, documento: l.chave, ok: true, mensagem: "Criado no Sienge (nº 9001)." }));
    progresso?.(r);
    return r;
  });
});
afterEach(cleanup);

describe("lote de NF (Gestão de comissões)", () => {
  it("lista as NF pendentes e os bloqueios por OS", async () => {
    renderizar();
    expect(await screen.findByText("Corretor Um")).toBeTruthy();
    expect(screen.getByText("Imobiliária Dois")).toBeTruthy();
    expect(screen.getByText(/OS-2026-00005/)).toBeTruthy();
    expect(screen.getByText(/não tem código de credor do Sienge/)).toBeTruthy();
  });

  it("nada é criado sem marcar, ver o resumo e confirmar", async () => {
    renderizar();
    await screen.findByText("Corretor Um");
    const botao = screen.getByRole("button", { name: /Criar títulos de NF \(0\)/ }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);

    fireEvent.click(screen.getByLabelText("Incluir Corretor Um da OS-2026-00003"));
    fireEvent.click(screen.getByLabelText("Incluir Imobiliária Dois da OS-2026-00004"));
    fireEvent.click(screen.getByRole("button", { name: /Criar títulos de NF \(2\)/ }));
    expect(await screen.findByText(/Vou criar/)).toBeTruthy();
    expect(screen.getByText(/MAD: 1/)).toBeTruthy();
    expect(screen.getByText(/SPE: 1/)).toBeTruthy();
    expect(lote.criarLoteNF).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar e criar no Sienge" }));
    await waitFor(() => expect(lote.criarLoteNF).toHaveBeenCalledTimes(1));
    expect(lote.criarLoteNF.mock.calls[0][0].map((l: { chave: string }) => l.chave)).toEqual(["OS2026-00003-101", "OS2026-00004-205"]);
    const resultado = await screen.findByRole("list", { name: "Resultado do lote" });
    expect(within(resultado).getAllByText(/Criado no Sienge/)).toHaveLength(2);
  });

  it("o filtro por empresa mostra só a MAD ou só a SPE, e marcar todas vale só para as visíveis", async () => {
    renderizar();
    await screen.findByText("Corretor Um");
    fireEvent.change(screen.getByLabelText("Filtrar por empresa pagadora"), { target: { value: "SPE" } });
    expect(screen.queryByText("Corretor Um")).toBeNull();
    fireEvent.click(screen.getByLabelText("Marcar todas as NF visíveis"));
    expect(screen.getByRole("button", { name: /Criar títulos de NF \(1\)/ })).toBeTruthy();
  });

  it("sem NF pendentes, mostra o estado vazio", async () => {
    lote.listarPendentesNF.mockResolvedValue({ linhas: [], bloqueios: [] });
    renderizar();
    expect(await screen.findByText("Nenhuma NF pendente")).toBeTruthy();
  });

  it("mostra a situação de cada substituição e só oferece tentar de novo na que deu erro", async () => {
    const pedido = (extra: Record<string, unknown>) => ({ id: "a", numero_os: "OS-2026-00001", beneficiario: "Ana", bill_id_prc: 10, bill_id_nf: 11, valor_centavos: 100, status: "concluido", teste_seco: false, mensagem: null, ...extra });
    sub.listarSubstituicoes.mockResolvedValue({
      modo: "ligado",
      pedidos: [pedido({}), pedido({ id: "b", beneficiario: "Bruno", status: "erro", mensagem: "Baixa não confirmada no Sienge." })],
    });
    renderizar();
    expect(await screen.findByText("Substituída")).toBeTruthy();
    expect(screen.getByText("Baixa não confirmada no Sienge.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Tentar de novo" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(sub.tentarDeNovo.mock.calls[0][0]).toMatchObject({ id: "b" }));
  });

  it("avisa quando o robô está desligado", async () => {
    sub.listarSubstituicoes.mockResolvedValue({ pedidos: [], modo: "desligado" });
    renderizar();
    expect(await screen.findByText(/O robô está desligado/)).toBeTruthy();
  });

  it("erro ao carregar aparece como alerta", async () => {
    lote.listarPendentesNF.mockRejectedValue(new Error("sem conexão"));
    renderizar();
    expect(await screen.findByText(/Não foi possível carregar as NF pendentes: sem conexão/)).toBeTruthy();
  });
});
