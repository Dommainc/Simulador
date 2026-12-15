import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Sienge from "../Sienge";

const auth = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
const repo = vi.hoisted(() => ({
  CHAVES_SIENGE: { empresaMAD: "sienge_empresa_mad", documentoNF: "sienge_documento_nf", indexadorReal: "sienge_indexador_real", planoComissao: "sienge_plano_comissao" },
  lerPadroes: vi.fn(),
  listarEmpreendimentosSienge: vi.fn(),
  salvarPadroes: vi.fn(),
  salvarEmpreendimentoSienge: vi.fn(),
  excluirEmpreendimentoSienge: vi.fn(),
}));

const sync = vi.hoisted(() => ({
  lerCatalogos: vi.fn(),
  ultimaSincronizacao: vi.fn(),
  sincronizarCatalogos: vi.fn(),
  sincronizarEmpreendimentosCV: vi.fn(),
}));

vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (auth.atual as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/lib/comissoes/sienge/sincronizar", () => sync);
vi.mock("@/lib/comissoes/cienge/repositorio", () => repo);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function renderizar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <Sienge />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const comoUsuario = (perfil: "admin" | "operador") => {
  auth.atual = { autorizacao: { email: "x@exemplo.com", perfil, tipo_padrao: "comissao" } };
};

beforeEach(() => {
  vi.clearAllMocks();
  repo.lerPadroes.mockResolvedValue({ empresaMAD: "10", documentoNF: "NF" });
  repo.listarEmpreendimentosSienge.mockResolvedValue([{ empreendimento_chave: "liv-primavera", empresa_spe: 20, building_id: 5, department_id: 6, resource_item: 7, centro_custo_id: 8 }]);
  repo.salvarPadroes.mockResolvedValue(undefined);
  repo.salvarEmpreendimentoSienge.mockResolvedValue(undefined);
  sync.lerCatalogos.mockResolvedValue({ documentos: [], indexadores: [], planos: [] });
  sync.ultimaSincronizacao.mockResolvedValue(null);
  sync.sincronizarCatalogos.mockResolvedValue({ total: 3, novos: 0, atualizados: 3, avisos: [], resumo: "1 documento, 1 indexador e 1 plano financeiro." });
  sync.sincronizarEmpreendimentosCV.mockResolvedValue({ total: 2, novos: 1, atualizados: 1, avisos: ["Os empreendimentos novos entraram sem códigos."], resumo: "1 empreendimento novo, 1 já cadastrados." });
});
afterEach(cleanup);

describe("tela de códigos do Sienge", () => {
  it("mostra os padrões e os empreendimentos cadastrados", async () => {
    comoUsuario("admin");
    renderizar();
    expect(await screen.findByText("liv-primavera")).toBeTruthy();
    await waitFor(() => expect((screen.getByLabelText("Empresa MAD") as HTMLInputElement).value).toBe("10"));
    expect((screen.getByLabelText("Documento NF") as HTMLInputElement).value).toBe("NF");
    expect(screen.getByText(/nada é enviado nem criado no Sienge/)).toBeTruthy();
  });

  it("operador só consulta: sem salvar, editar nem remover", async () => {
    comoUsuario("operador");
    renderizar();
    await screen.findByText("liv-primavera");
    expect(screen.queryByRole("button", { name: /Salvar padrões/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Remover/ })).toBeNull();
    expect(screen.getByText(/Só administradores editam/)).toBeTruthy();
  });

  it("administrador salva os padrões", async () => {
    comoUsuario("admin");
    renderizar();
    await waitFor(() => expect((screen.getByLabelText("Empresa MAD") as HTMLInputElement).value).toBe("10"));
    fireEvent.change(screen.getByLabelText("Indexador Real"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar padrões" }));
    await waitFor(() => expect(repo.salvarPadroes).toHaveBeenCalledWith({ empresaMAD: "10", documentoNF: "NF", documentoPRC: "", indexadorReal: "1", planoComissao: "" }));
  });

  it("número inválido nos padrões trava o salvar", async () => {
    comoUsuario("admin");
    renderizar();
    await waitFor(() => expect((screen.getByLabelText("Empresa MAD") as HTMLInputElement).value).toBe("10"));
    fireEvent.change(screen.getByLabelText("Empresa MAD"), { target: { value: "abc" } });
    expect((screen.getByRole("button", { name: "Salvar padrões" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/maior que zero/);
  });

  it("adiciona um empreendimento com a chave normalizada, aceitando campos em branco", async () => {
    comoUsuario("admin");
    renderizar();
    await screen.findByText("liv-primavera");
    fireEvent.change(screen.getByLabelText("Nome do empreendimento"), { target: { value: "Unic Primavera" } });
    expect(screen.getByText(/Chave: unic-primavera/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Código da SPE"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar empreendimento" }));
    await waitFor(() =>
      expect(repo.salvarEmpreendimentoSienge).toHaveBeenCalledWith({ empreendimento_chave: "unic-primavera", empresa_spe: 30, building_id: null, department_id: null, resource_item: null, centro_custo_id: null }),
    );
  });

  it("sem nome ou com código inválido, o botão de adicionar fica travado", async () => {
    comoUsuario("admin");
    renderizar();
    await screen.findByText("liv-primavera");
    const botao = screen.getByRole("button", { name: "Adicionar empreendimento" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Nome do empreendimento"), { target: { value: "Teste" } });
    expect(botao.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Obra"), { target: { value: "-3" } });
    expect(botao.disabled).toBe(true);
  });

  it("editar carrega o empreendimento no formulário e mantém a chave", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar liv-primavera" }));
    expect((screen.getByLabelText("Código da SPE") as HTMLInputElement).value).toBe("20");
    fireEvent.change(screen.getByLabelText("Centro de custo"), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() =>
      expect(repo.salvarEmpreendimentoSienge).toHaveBeenCalledWith({ empreendimento_chave: "liv-primavera", empresa_spe: 20, building_id: 5, department_id: 6, resource_item: 7, centro_custo_id: 99 }),
    );
  });

  it("depois de sincronizar as listas, NF, Real e plano são escolhidos numa lista", async () => {
    comoUsuario("admin");
    sync.lerCatalogos.mockResolvedValue({ documentos: [{ codigo: "NF", nome: "Nota fiscal" }], indexadores: [{ codigo: "1", nome: "Real" }], planos: [] });
    renderizar();
    await waitFor(() => expect((screen.getByLabelText("Documento NF") as HTMLElement).tagName).toBe("SELECT"));
    // o plano não tem lista: continua campo de digitar
    expect((screen.getByLabelText(/Plano financeiro/) as HTMLElement).tagName).toBe("INPUT");
    fireEvent.change(screen.getByLabelText("Documento NF"), { target: { value: "NF" } });
    fireEvent.change(screen.getByLabelText("Indexador Real"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar padrões" }));
    await waitFor(() => expect(repo.salvarPadroes).toHaveBeenCalledWith({ empresaMAD: "10", documentoNF: "NF", documentoPRC: "", indexadorReal: "1", planoComissao: "" }));
  });

  it("botões de sincronizar: as listas vêm do Sienge e os empreendimentos do CV; operador não executa", async () => {
    comoUsuario("admin");
    renderizar();
    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar listas do Sienge" }));
    await waitFor(() => expect(sync.sincronizarCatalogos).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/1 documento, 1 indexador/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sincronizar com o CV" }));
    await waitFor(() => expect(sync.sincronizarEmpreendimentosCV).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/entraram sem códigos/)).toBeTruthy();
    cleanup();
    comoUsuario("operador");
    renderizar();
    await screen.findByText("liv-primavera");
    expect(screen.queryByRole("button", { name: /Sincronizar/ })).toBeNull();
    expect(screen.getAllByText("Ainda não sincronizado").length).toBeGreaterThan(0);
  });
});
