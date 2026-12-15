import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Configuracoes from "@/pages/admin/AdminComissoes";
import { comPadroes } from "@/lib/comissoes/config/definicoes";

const auth = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
const cfg = vi.hoisted(() => ({
  lerParametros: vi.fn(),
  salvarParametros: vi.fn(),
  listarEmpresasSienge: vi.fn(),
  salvarEmpresaSienge: vi.fn(),
  excluirEmpresaSienge: vi.fn(),
  listarCentrosCustoSienge: vi.fn(),
  salvarCentroCustoSienge: vi.fn(),
  excluirCentroCustoSienge: vi.fn(),
}));
const sienge = vi.hoisted(() => ({
  CHAVES_SIENGE: { empresaMAD: "sienge_empresa_mad", documentoNF: "sienge_documento_nf", indexadorReal: "sienge_indexador_real", planoComissao: "sienge_plano_comissao" },
  lerPadroes: vi.fn(),
  listarEmpreendimentosSienge: vi.fn(),
  salvarPadroes: vi.fn(),
  salvarEmpreendimentoSienge: vi.fn(),
  excluirEmpreendimentoSienge: vi.fn(),
}));

vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (auth.atual as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/lib/comissoes/config/repositorio", () => cfg);
const sync = vi.hoisted(() => ({
  lerCatalogos: vi.fn(),
  ultimaSincronizacao: vi.fn(),
  sincronizarEmpresas: vi.fn(),
  sincronizarCentrosCusto: vi.fn(),
  sincronizarCatalogos: vi.fn(),
  sincronizarEmpreendimentosCV: vi.fn(),
}));
vi.mock("@/lib/comissoes/cienge/repositorio", () => sienge);
vi.mock("@/lib/comissoes/sienge/sincronizar", () => sync);
const pagina = vi.hoisted(() => (nome: string) => async () => {
  const React = await import("react");
  return { default: ({ embutida }: { embutida?: boolean }) => React.createElement("div", null, "página " + nome + (embutida ? " (embutida)" : "")) };
});
vi.mock("@/pages/comissoes/Beneficiarios", pagina("beneficiários"));
vi.mock("@/pages/comissoes/Regras", pagina("regras"));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function renderizar(aba?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[aba ? `/dashboard/admin?aba=comissoes&sub=${aba}` : "/dashboard/admin?aba=comissoes"]}>
        <Configuracoes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const comoUsuario = (perfil: "admin" | "operador") => {
  auth.atual = { autorizacao: { email: "x@exemplo.com", perfil, tipo_padrao: "comissao" } };
};

beforeEach(() => {
  vi.clearAllMocks();
  cfg.lerParametros.mockImplementation(async (grupo: "cv" | "sienge" | "fixos") => comPadroes(grupo, {}));
  cfg.salvarParametros.mockResolvedValue(undefined);
  cfg.listarEmpresasSienge.mockResolvedValue([{ codigo: 10, nome: "MAD Imobiliária", cnpj: "11.222.333/0001-81", tipo: "mad" }]);
  cfg.salvarEmpresaSienge.mockResolvedValue(undefined);
  cfg.listarCentrosCustoSienge.mockResolvedValue([{ codigo: 8, nome: "Liv Primavera", empresa_codigo: 10 }]);
  cfg.salvarCentroCustoSienge.mockResolvedValue(undefined);
  sync.lerCatalogos.mockResolvedValue({ documentos: [], indexadores: [], planos: [] });
  sync.ultimaSincronizacao.mockResolvedValue("2026-11-25T17:30:00.000Z");
  sync.sincronizarEmpresas.mockResolvedValue({ total: 3, novos: 2, atualizados: 1, avisos: ["Empresas novas entraram como SPE. Se alguma for a MAD, troque o tipo."], resumo: "2 empresas novas, 1 atualizada." });
  sync.sincronizarCentrosCusto.mockResolvedValue({ total: 4, novos: 4, atualizados: 0, avisos: [], resumo: "4 centros de custo novos, 0 atualizados." });
  sienge.lerPadroes.mockResolvedValue({});
  sienge.listarEmpreendimentosSienge.mockResolvedValue([{ empreendimento_chave: "liv-primavera", empresa_spe: 20, building_id: 5, department_id: 6, resource_item: 7, centro_custo_id: 8 }]);
});
afterEach(cleanup);

describe("aba Comissões do painel administrativo", () => {
  it("beneficiários e regras são sub-abas (a primeira é beneficiários); histórico e nova venda ficam na gestão", async () => {
    comoUsuario("admin");
    renderizar();
    expect(await screen.findByText("página beneficiários (embutida)")).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Beneficiários", "Regras", "Empresas", "Centros de custo", "Sienge", "CV", "Valores fixos"]);
    cleanup();
    renderizar("regras");
    expect(await screen.findByText("página regras (embutida)")).toBeTruthy();
  });

  it("lista as empresas cadastradas; operador só consulta", async () => {
    comoUsuario("operador");
    renderizar("empresas");
    expect(await screen.findByText("MAD Imobiliária")).toBeTruthy();
    expect(screen.getByText(/só podem ser alterados por quem configura o módulo/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Adicionar empresa" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Remover/ })).toBeNull();
  });

  it("administrador adiciona uma empresa; código inválido ou sem nome trava", async () => {
    comoUsuario("admin");
    renderizar("empresas");
    await screen.findByText("MAD Imobiliária");
    const botao = screen.getByRole("button", { name: "Adicionar empresa" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Código no Sienge"), { target: { value: "abc" } });
    fireEvent.change(screen.getByLabelText("Nome da empresa"), { target: { value: "SPE Liv" } });
    expect(botao.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/número inteiro/);
    fireEvent.change(screen.getByLabelText("Código no Sienge"), { target: { value: "20" } });
    fireEvent.click(botao);
    await waitFor(() => expect(cfg.salvarEmpresaSienge).toHaveBeenCalledWith({ codigo: 20, nome: "SPE Liv", cnpj: null, tipo: "spe" }));
  });

  it("centros de custo: mostra o catálogo com a empresa e os empreendimentos; adiciona com empresa", async () => {
    comoUsuario("admin");
    renderizar("centros-custo");
    expect((await screen.findAllByText("Liv Primavera")).length).toBeGreaterThan(0);
    expect(screen.getByText("liv-primavera")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Código do centro de custo"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Nome do centro de custo"), { target: { value: "Unic" } });
    await waitFor(() => expect(screen.getByRole("option", { name: "MAD Imobiliária" })).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Empresa"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar centro de custo" }));
    await waitFor(() => expect(cfg.salvarCentroCustoSienge).toHaveBeenCalledWith({ codigo: 9, nome: "Unic", empresa_codigo: 10 }));
  });

  it("aba CV: mostra os padrões (ERP não) e salva só o que mudou", async () => {
    comoUsuario("admin");
    renderizar("cv");
    await waitFor(() => expect((screen.getByLabelText("Enviar ao ERP") as HTMLSelectElement).value).toBe("nao"));
    expect((screen.getByLabelText("Forma de pagamento") as HTMLInputElement).value).toBe("PI12");
    const salvar = screen.getByRole("button", { name: "Salvar configurações" }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true); // nada mudou
    fireEvent.change(screen.getByLabelText("Enviar ao ERP"), { target: { value: "sim" } });
    fireEvent.click(salvar);
    await waitFor(() => expect(cfg.salvarParametros).toHaveBeenCalledWith({ cv_enviar_erp: "sim" }));
  });

  it("aba CV: valor inválido trava o salvar", async () => {
    comoUsuario("admin");
    renderizar("cv");
    await waitFor(() => expect((screen.getByLabelText("Forma de pagamento") as HTMLInputElement).value).toBe("PI12"));
    fireEvent.change(screen.getByLabelText("Indexador da comissão (Sienge)"), { target: { value: "0" } });
    expect((screen.getByRole("button", { name: "Salvar configurações" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/maior que zero/)).toBeTruthy();
  });

  it("operador vê os valores da aba CV sem poder editar", async () => {
    comoUsuario("operador");
    renderizar("cv");
    await waitFor(() => expect((screen.getByLabelText("Enviar ao ERP") as HTMLSelectElement).value).toBe("nao"));
    expect((screen.getByLabelText("Enviar ao ERP") as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Salvar configurações" })).toBeNull();
  });

  it("valores fixos: mostra em reais e grava em centavos", async () => {
    comoUsuario("admin");
    renderizar("fixos");
    await waitFor(() => expect((screen.getByLabelText("Valor do coordenador do time") as HTMLInputElement).value).toBe("200,00"));
    fireEvent.change(screen.getByLabelText("Valor do coordenador do time"), { target: { value: "250,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar configurações" }));
    await waitFor(() => expect(cfg.salvarParametros).toHaveBeenCalledWith({ fixo_valor_coordenador: "25000" }));
  });

  it("sub-aba desconhecida cai em beneficiários", async () => {
    comoUsuario("admin");
    renderizar("xyz");
    expect(await screen.findByText("página beneficiários (embutida)")).toBeTruthy();
  });

  it("Empresas: o botão sincroniza com o Sienge, mostra o resultado e recarrega a lista; mostra a última vez", async () => {
    comoUsuario("admin");
    renderizar("empresas");
    expect(await screen.findByText(/Última sincronização: 25\/11/)).toBeTruthy();
    cfg.listarEmpresasSienge.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Sincronizar com o Sienge" }));
    await waitFor(() => expect(sync.sincronizarEmpresas).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("2 empresas novas, 1 atualizada.")).toBeTruthy();
    expect(screen.getByText(/entraram como SPE/)).toBeTruthy();
    await waitFor(() => expect(cfg.listarEmpresasSienge).toHaveBeenCalled());
  });

  it("Centros de custo: o botão sincroniza com o Sienge; erro aparece na tela", async () => {
    comoUsuario("admin");
    renderizar("centros-custo");
    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar com o Sienge" }));
    await waitFor(() => expect(sync.sincronizarCentrosCusto).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("4 centros de custo novos, 0 atualizados.")).toBeTruthy();
    cleanup();
    sync.sincronizarCentrosCusto.mockRejectedValue(new Error("O acesso ao Sienge ainda não foi configurado."));
    renderizar("centros-custo");
    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar com o Sienge" }));
    expect(await screen.findByText(/ainda não foi configurado/)).toBeTruthy();
  });

  it("operador vê a última sincronização, mas não executa", async () => {
    comoUsuario("operador");
    renderizar("empresas");
    expect(await screen.findByText(/Última sincronização/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sincronizar/ })).toBeNull();
  });
});
