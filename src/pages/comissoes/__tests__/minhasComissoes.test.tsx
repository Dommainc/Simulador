import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import MinhasComissoes from "../MinhasComissoes";

const acesso = vi.hoisted(() => ({ atual: { lancar: false, enviar: false, configurar: true, verProprias: true, email: "", idCorretorCv: null as string | null, carregando: false } }));
vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => acesso.atual }));

const banco = vi.hoisted(() => ({ chamarComissoes: vi.fn() }));
vi.mock("@/lib/comissoes/banco", () => ({ chamarComissoes: banco.chamarComissoes, comissoesDisponivel: true }));

const repo = vi.hoisted(() => ({ listarBeneficiarios: vi.fn() }));
vi.mock("@/lib/comissoes/beneficiarios/repositorio", () => repo);

const resposta = {
  vinculado: true,
  avisos: [],
  resumo: { previstas: 100000, pendentes: 250000, pagas: 50000, quantidade: { prevista: 1, pendente: 2, paga: 1 } },
  linhas: [
    { chave: "a", situacao: "prevista", numeroOS: null, reserva: "10", empreendimento: "Liv Primavera", unidade: "01 · 305", cliente: "Maria S.", dataVenda: "2026-11-10", papel: "Corretor", valorCentavos: 100000, vencimento: null, dataPagamento: null, andamento: "Reserva no CV" },
    { chave: "b", situacao: "paga", numeroOS: "OS-2026-00003", reserva: "11", empreendimento: "Liv Aurora", unidade: "02 · 101", cliente: "João P.", dataVenda: "2026-10-05", papel: "Corretor", valorCentavos: 50000, vencimento: "2026-11-10", dataPagamento: null, andamento: "Pago" },
  ],
};

const base = { id: "x", documento: null, banco: null, agencia: null, conta: null, titular: null, pix: null, ativo: true, sincronizado_em: null, banco_consultado_em: null, atualizado_em: "", atualizado_por: null };

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MinhasComissoes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  acesso.atual = { lancar: false, enviar: false, configurar: true, verProprias: true, email: "", idCorretorCv: null, carregando: false };
  banco.chamarComissoes.mockResolvedValue(resposta);
  repo.listarBeneficiarios.mockResolvedValue([
    { ...base, id: "1", tipo: "corretor", id_cv: "301", nome: "Corretor Um" },
    { ...base, id: "2", tipo: "usuario", id_cv: "11", nome: "Gerente Dois" },
  ]);
});
afterEach(cleanup);

describe("Minhas comissões: ver como corretor (administrador)", () => {
  it("sem vínculo, o administrador vê o seletor e o aviso, e não consulta o portal ainda", async () => {
    renderizar();
    expect(await screen.findByText(/Escolha um corretor acima/)).toBeTruthy();
    expect(screen.getByLabelText("Ver como corretor")).toBeTruthy();
    expect(banco.chamarComissoes).not.toHaveBeenCalled();
  });

  it("ao escolher o corretor, consulta o portal dele e mostra KPIs e extrato", async () => {
    renderizar();
    await screen.findByText(/Escolha um corretor acima/);
    await waitFor(() => expect(repo.listarBeneficiarios).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Ver como corretor"), { target: { value: "Corretor Um (301)" } });
    expect(await screen.findByText("Vendo as comissões de Corretor Um · somente leitura")).toBeTruthy();
    expect(banco.chamarComissoes).toHaveBeenCalledWith("/portal", { comoCorretor: "301" });
    expect(await screen.findByText("Total das comissões")).toBeTruthy();
    expect(screen.getByText("Liv Primavera")).toBeTruthy();
    expect(screen.getByText("Pago no Sienge")).toBeTruthy();
    // gerente não entra na lista de corretores
    expect(document.querySelectorAll("#corretores-do-portal option")).toHaveLength(1);
  });

  it("Voltar às minhas sai do modo e some a faixa", async () => {
    renderizar();
    await screen.findByText(/Escolha um corretor acima/);
    await waitFor(() => expect(repo.listarBeneficiarios).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Ver como corretor"), { target: { value: "Corretor Um (301)" } });
    await screen.findByText("Vendo as comissões de Corretor Um · somente leitura");
    fireEvent.click(screen.getByRole("button", { name: /Voltar às minhas/ }));
    await waitFor(() => expect(screen.queryByText(/Vendo as comissões de/)).toBeNull());
  });

  it("quem não configura não vê o seletor", async () => {
    acesso.atual = { ...acesso.atual, configurar: false, idCorretorCv: "301" };
    renderizar();
    expect(await screen.findByText("Total das comissões")).toBeTruthy();
    expect(screen.queryByLabelText("Ver como corretor")).toBeNull();
    expect(banco.chamarComissoes).toHaveBeenCalledWith("/portal", undefined);
  });
});
