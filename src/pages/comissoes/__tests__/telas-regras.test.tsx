import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import Regras from "../Regras";

const auth = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
const repo = vi.hoisted(() => ({
  listarRegras: vi.fn(),
  salvarRegra: vi.fn(),
  excluirRegra: vi.fn(),
  lerConfiguracoes: vi.fn(),
  salvarConfiguracoes: vi.fn(),
}));

vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (auth.atual as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/lib/comissoes/regras/repositorio", () => repo);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const config = { diretor_vendas: "", diretor_financeiro: "", aviso: "Aviso" };

function renderizar(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function comoUsuario(perfil: "admin" | "operador") {
  auth.atual = { autorizacao: { email: "x@exemplo.com", perfil, tipo_padrao: "comissao" } };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo.listarRegras.mockResolvedValue(Object.values(REGRAS_SEED));
  repo.lerConfiguracoes.mockResolvedValue(config);
  repo.salvarRegra.mockResolvedValue("novo-id");
});
afterEach(cleanup);

describe("tela de regras", () => {
  it("lista as regras de comissão com o resumo das taxas", async () => {
    comoUsuario("admin");
    renderizar(<Regras />);
    expect(await screen.findByText("IMOB · até 5 vendas")).toBeTruthy();
    expect(screen.getByText("4,2% Imobiliária + 0,5% Viabilizador")).toBeTruthy();
    expect(screen.getAllByText("Ativa")).toHaveLength(5);
  });

  it("admin edita uma regra e salva com a taxa nova", async () => {
    comoUsuario("admin");
    renderizar(<Regras />);
    fireEvent.click(await screen.findByRole("button", { name: /IMOB · até 5 vendas/ }));
    const taxas = screen.getAllByLabelText("Taxa em %");
    fireEvent.change(taxas[1], { target: { value: "0,55" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar regra" }));
    await waitFor(() => expect(repo.salvarRegra).toHaveBeenCalledTimes(1));
    const enviada = repo.salvarRegra.mock.calls[0][0];
    expect(enviada.id).toBe("imob_ate_5");
    expect(enviada.papeis[1]).toMatchObject({ papel: "viabilizador", percentual: 0.55 });
  });

  it("mostra erros de validação e não salva", async () => {
    comoUsuario("admin");
    renderizar(<Regras />);
    fireEvent.click(await screen.findByRole("button", { name: /Nova regra/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar regra" }));
    expect(await screen.findByText("Dê um nome à regra.")).toBeTruthy();
    expect(repo.salvarRegra).not.toHaveBeenCalled();
  });

  it("mostra a mensagem do banco quando há conflito de vigência", async () => {
    comoUsuario("admin");
    repo.salvarRegra.mockRejectedValue({ code: "23P01" });
    renderizar(<Regras />);
    fireEvent.click(await screen.findByRole("button", { name: /IMOB · até 5 vendas/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar regra" }));
    expect(await screen.findByText(/Já existe uma regra ativa/)).toBeTruthy();
  });

  it("operador vê as regras sem poder editar", async () => {
    comoUsuario("operador");
    renderizar(<Regras />);
    expect(screen.queryByRole("button", { name: /Nova regra/ })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /IMOB · até 5 vendas/ }));
    expect(screen.queryByRole("button", { name: "Salvar regra" })).toBeNull();
    expect(screen.getByText("Só administradores podem alterar regras.")).toBeTruthy();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).closest("fieldset")?.disabled).toBe(true);
  });
});

