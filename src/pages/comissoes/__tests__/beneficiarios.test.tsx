import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Beneficiarios from "../Beneficiarios";

const auth = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
const repo = vi.hoisted(() => ({ listarBeneficiarios: vi.fn(), atualizarBeneficiario: vi.fn(), historicoDoPix: vi.fn() }));
const sync = vi.hoisted(() => ({ sincronizarComCV: vi.fn() }));
const siengeRepo = vi.hoisted(() => ({ gravarCodigoSienge: vi.fn() }));
const painel = vi.hoisted(() => ({ listarPessoasDoPainel: vi.fn(), trazerDoPainel: vi.fn() }));

vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (auth.atual as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/lib/comissoes/beneficiarios/repositorio", () => repo);
vi.mock("@/lib/comissoes/beneficiarios/sincronizar", () => sync);
vi.mock("@/lib/comissoes/cienge/repositorio", () => siengeRepo);
// Só as duas chamadas ao banco são trocadas; a lógica pura de ligação (indexar, marcar, o que falta) é a de verdade.
vi.mock("@/lib/comissoes/beneficiarios/painel", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/comissoes/beneficiarios/painel")>()), ...painel }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const base = { documento: null, banco: null, agencia: null, conta: null, titular: null, ativo: true, sincronizado_em: null, atualizado_em: "2026-11-17T10:00:00Z", atualizado_por: null };
const DADOS = [
  { ...base, id: "1", tipo: "corretor", id_cv: "341", nome: "Corretor Um", pix: null },
  { ...base, id: "2", tipo: "usuario", id_cv: "11", nome: "Gerente Dois", pix: "52998224725", documento: "111.222.333-44" },
  { ...base, id: "3", tipo: "fixo", id_cv: null, nome: "Carolina Salgado", pix: null },
];

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Beneficiarios />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const comoUsuario = (perfil: "admin" | "operador") => {
  auth.atual = { autorizacao: { email: "x@exemplo.com", perfil, tipo_padrao: "comissao" } };
};

beforeEach(() => {
  vi.clearAllMocks();
  repo.listarBeneficiarios.mockResolvedValue(DADOS);
  repo.atualizarBeneficiario.mockResolvedValue(undefined);
  repo.historicoDoPix.mockResolvedValue([]);
  siengeRepo.gravarCodigoSienge.mockResolvedValue(undefined);
  sync.sincronizarComCV.mockResolvedValue({ total: 2, porTipo: {}, erros: [] });
  painel.listarPessoasDoPainel.mockResolvedValue([
    { tipo: "corretor", id_cv: "341", nome: "Corretor Um", rotulo: "Corretor com acesso · Time Sul" },
    { tipo: "corretor", id_cv: "500", nome: "Corretor Novo", rotulo: "Corretor com acesso" },
    { tipo: "usuario", id_cv: "77", nome: "Gerente Sete", rotulo: "Gerente · Time Norte" },
  ]);
  painel.trazerDoPainel.mockResolvedValue(2);
});
afterEach(cleanup);

describe("tela de beneficiários", () => {
  it("lista as pessoas, mostra quem está sem Pix e filtra", async () => {
    comoUsuario("admin");
    renderizar();
    expect(await screen.findByText("Corretor Um")).toBeTruthy();
    expect(screen.getByText(/3 beneficiários ativos · 2 sem Pix/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Só sem Pix/ }));
    expect(screen.queryByText("Gerente Dois")).toBeNull();
    fireEvent.change(screen.getByLabelText(/Buscar por nome/), { target: { value: "carolina" } });
    expect(screen.getByText("Carolina Salgado")).toBeTruthy();
    expect(screen.queryByText("Corretor Um")).toBeNull();
  });

  it("marca quem já está no painel e filtra só por eles", async () => {
    comoUsuario("admin");
    renderizar();
    expect(await screen.findByText("Corretor com acesso · Time Sul")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Só quem está no painel (3)" }));
    expect(screen.getByText("Corretor Um")).toBeTruthy();
    expect(screen.queryByText("Gerente Dois")).toBeNull();
    expect(screen.queryByText("Carolina Salgado")).toBeNull();
  });

  it("traz do painel só quem ainda não é beneficiário", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Trazer do painel (2)" }));
    await waitFor(() => expect(painel.trazerDoPainel).toHaveBeenCalledTimes(1));
    expect(painel.trazerDoPainel.mock.calls[0][0].map((p: { id_cv: string }) => p.id_cv)).toEqual(["500", "77"]);
  });

  it("operador só consulta: sem editar nem sincronizar", async () => {
    comoUsuario("operador");
    renderizar();
    await screen.findByText("Corretor Um");
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Sincronizar/ })).toBeNull();
    expect(screen.getByText(/Só administradores editam/)).toBeTruthy();
  });

  it("administrador informa um Pix válido e a chave vai normalizada; Pix inválido trava o salvar", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Corretor Um" }));
    const dialogo = await screen.findByRole("dialog");
    const campo = within(dialogo).getByLabelText("Chave Pix");
    fireEvent.change(campo, { target: { value: "529.982.247-26" } });
    expect(within(dialogo).getByRole("alert").textContent).toMatch(/CPF inválido/);
    expect((within(dialogo).getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(campo, { target: { value: "529.982.247-25" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(repo.atualizarBeneficiario).toHaveBeenCalledTimes(1));
    expect(repo.atualizarBeneficiario.mock.calls[0][0]).toBe("1");
    expect(repo.atualizarBeneficiario.mock.calls[0][1]).toMatchObject({ pix: "52998224725" });
  });

  it("trocar um Pix que já existe pede confirmação", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Gerente Dois" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Chave Pix"), { target: { value: "novo@exemplo.com" } });
    expect((within(dialogo).getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar a troca" }));
    expect((within(dialogo).getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("administrador informa o código do credor no Sienge; só grava o código quando ele muda", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Corretor Um" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(repo.atualizarBeneficiario).toHaveBeenCalledTimes(1));
    expect(siengeRepo.gravarCodigoSienge).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByRole("button", { name: "Editar Corretor Um" }));
    const outro = await screen.findByRole("dialog");
    fireEvent.change(within(outro).getByLabelText("Código do credor no Sienge"), { target: { value: "1234" } });
    fireEvent.click(within(outro).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(siengeRepo.gravarCodigoSienge).toHaveBeenCalledWith("1", 1234));
  });

  it("código do Sienge inválido trava o salvar", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Corretor Um" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Código do credor no Sienge"), { target: { value: "12a" } });
    expect((within(dialogo).getByRole("button", { name: "Salvar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(dialogo).getByText(/Use só números/)).toBeTruthy();
  });

  it("o botão sincroniza com o CV", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: /Sincronizar com o CV/ }));
    await waitFor(() => expect(sync.sincronizarComCV).toHaveBeenCalledTimes(1));
  });
});
