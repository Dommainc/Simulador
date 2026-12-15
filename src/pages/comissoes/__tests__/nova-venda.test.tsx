import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import NovaVenda from "../NovaVenda";

const auth = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
const repo = vi.hoisted(() => ({ listarRegras: vi.fn(), lerConfiguracoes: vi.fn() }));
const ajustes = vi.hoisted(() => ({ listarAjustes: vi.fn(), salvarAjustes: vi.fn() }));
const emissao = vi.hoisted(() => ({ buscarOSAtiva: vi.fn(), cancelarOS: vi.fn(), emitirOS: vi.fn(), enviarPDF: vi.fn() }));
const cv = vi.hoisted(() => ({
  buscarVenda: vi.fn(),
  lerComissoesV3: vi.fn(),
  criarComissaoV3: vi.fn(),
  ErroCV: class ErroCV extends Error {
    constructor(
      public codigo: string,
      m: string,
    ) {
      super(m);
    }
  },
}));

// A PRC está desligada no sistema; o caso do fluxo antigo a liga.
const prc = vi.hoisted(() => ({ ligada: false }));
vi.mock("@/lib/comissoes/sienge/prc", () => ({
  get PRC_LIGADA() {
    return prc.ligada;
  },
}));
vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (auth.atual as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/lib/comissoes/regras/repositorio", () => repo);
vi.mock("@/lib/comissoes/os/ajustes", () => ajustes);
vi.mock("@/lib/comissoes/os/emissao", () => emissao);
vi.mock("@/lib/comissoes/cv/cliente", () => cv);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const config = { diretor_vendas: "", diretor_financeiro: "", aviso: "" };

type Props = Parameters<typeof NovaVenda>[0];
function renderizar(props: Props = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NovaVenda {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const buscar = (id: string) => {
  fireEvent.change(screen.getByLabelText("ID da reserva"), { target: { value: id } });
  fireEvent.submit(screen.getByLabelText("ID da reserva").closest("form") as HTMLFormElement);
};

const comGerencia = {
  ...REGRAS_SEED.imob_ate_5,
  id: "r-imob",
  vigenciaInicio: "2020-01-01",
  papeis: [...REGRAS_SEED.imob_ate_5.papeis, { papel: "gerenciaDomma", base: "venda" as const, percentual: 0.6, pctAntecipacao: 0, ordemAntecipacao: 0 }],
};

/** Reserva 1242 do CV (sem pessoas da Domma nas comissões). */
const vendaDoCV = {
  achou: true,
  mensagem: "",
  reserva: {},
  avisos: [],
  pessoas: [],
  brutos: { reserva: { idreserva: 1242 }, condicoes: [], comissoes: [], usuarios: [] },
  venda: {
    idreserva: "1242",
    campos: { empreendimento: "Seleto Inhaúma", bloco: "BLOCO 01", unidade: "2210", cliente: "Cliente do CV", corretor: "Corretor do CV", imobiliaria: "Imobiliária do CV", valorVenda: "352.000,00", valorAto: "2.000,00", dataVenda: "2026-11-20" },
    doCV: ["empreendimento", "bloco", "unidade", "cliente", "corretor", "imobiliaria", "valorVenda", "valorAto", "dataVenda"],
    calculados: [],
    faltando: [],
    series: [],
    avisos: [],
  },
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  prc.ligada = false;
  auth.atual = { autorizacao: { email: "x@exemplo.com", perfil: "operador", tipo_padrao: "comissao" } };
  repo.listarRegras.mockResolvedValue([comGerencia]);
  repo.lerConfiguracoes.mockResolvedValue(config);
  ajustes.listarAjustes.mockResolvedValue([]);
  emissao.buscarOSAtiva.mockResolvedValue(null);
  cv.buscarVenda.mockResolvedValue(vendaDoCV);
});
afterEach(cleanup);

describe("Nova comissão pelo ID da reserva", () => {
  it("antes da reserva, só pede o ID: nada de venda, regra ou botão de gerar", () => {
    renderizar();
    expect(screen.getByText(/Digite o ID da reserva e aperte Enter/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Venda" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Gerar OS/ })).toBeNull();
  });

  it("Enter busca a reserva e a venda vem pronta, com a regra aplicada e quem recebe", async () => {
    renderizar();
    buscar(" 1242 ");
    expect(await screen.findByText(/Reserva 1242 carregada/)).toBeTruthy();
    expect(cv.buscarVenda).toHaveBeenCalledWith({ idreserva: "1242" }, undefined, expect.any(Function));
    const venda = within(screen.getByRole("region", { name: "Venda" }));
    expect(venda.getByText("Cliente do CV")).toBeTruthy();
    expect(venda.getByText("Seleto Inhaúma · Bl BLOCO 01 · Un 2210")).toBeTruthy();
    expect(venda.getByText("20/11/2026")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Regra" })).getByText(/IMOB · /)).toBeTruthy();
    expect(await screen.findByDisplayValue("2.112,00")).toBeTruthy(); // Gerência Domma: 0,6% de R$ 352.000
    expect(screen.getByText("Total da OS")).toBeTruthy();
  });

  it("com o ID vindo da lista, a busca começa sozinha e o tipo pedido vale", async () => {
    renderizar({ reservaInicial: "1242", tipoInicial: "premio" });
    expect(await screen.findByText(/Reserva 1242 carregada/)).toBeTruthy();
    expect(cv.buscarVenda).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Prêmio" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("sem ID, avisa e não busca", () => {
    renderizar();
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(screen.getByRole("alert").textContent).toBe("Digite o ID da reserva.");
    expect(cv.buscarVenda).not.toHaveBeenCalled();
  });

  it("reserva não encontrada mostra a mensagem do CV", async () => {
    cv.buscarVenda.mockResolvedValue({ achou: false, mensagem: "Reserva 9 não encontrada no CV." });
    renderizar();
    buscar("9");
    expect(await screen.findByText("Reserva 9 não encontrada no CV.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Venda" })).toBeNull();
  });

  it("erro do CV aparece com a mensagem dele", async () => {
    cv.buscarVenda.mockRejectedValue(new cv.ErroCV("rede", "O CV não respondeu."));
    renderizar();
    buscar("1242");
    expect(await screen.findByText("O CV não respondeu.")).toBeTruthy();
  });

  it("operador vê só Gerar OS (sem envio ao Sienge); falta dado bloqueia e a lista diz o quê", async () => {
    renderizar();
    buscar("1242");
    await screen.findByText(/Reserva 1242 carregada/);
    const gerar = (await screen.findByRole("button", { name: "Gerar OS" })) as HTMLButtonElement;
    expect(gerar.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /enviar PRC/ })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Falta para gerar" })).getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("com a PRC desligada, o administrador também vê só Gerar OS", async () => {
    auth.atual = { autorizacao: { email: "x@exemplo.com", perfil: "admin", tipo_padrao: "comissao" } };
    renderizar();
    buscar("1242");
    await screen.findByText(/Reserva 1242 carregada/);
    expect(await screen.findByRole("button", { name: "Gerar OS" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /enviar PRC/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Só gerar a OS" })).toBeNull();
  });

  it("com a PRC ligada, o administrador vê Gerar OS e enviar PRC ao Sienge e Só gerar a OS; no prêmio, só Gerar OS", async () => {
    prc.ligada = true;
    auth.atual = { autorizacao: { email: "x@exemplo.com", perfil: "admin", tipo_padrao: "comissao" } };
    repo.listarRegras.mockResolvedValue([comGerencia, { ...comGerencia, id: "r-premio", tipo: "premio", variante: "prêmio campanha", dommaMinimoCentavos: null }]);
    renderizar();
    buscar("1242");
    expect(await screen.findByRole("button", { name: "Gerar OS e enviar PRC ao Sienge" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Só gerar a OS" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Prêmio" }));
    expect(await screen.findByRole("button", { name: "Gerar OS" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /enviar PRC/ })).toBeNull();
  });

  it("o seletor Comissão | Prêmio troca a regra aplicada", async () => {
    repo.listarRegras.mockResolvedValue([comGerencia, { ...comGerencia, id: "r-premio", tipo: "premio", variante: "prêmio campanha", dommaMinimoCentavos: null }]);
    renderizar();
    buscar("1242");
    const regra = () => within(screen.getByRole("region", { name: "Regra" }));
    await screen.findByText(/Reserva 1242 carregada/);
    expect(await regra().findByText(/IMOB · até 5 vendas/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Prêmio" }));
    expect(await regra().findByText(/prêmio campanha/)).toBeTruthy();
  });

  it("com mais de uma regra, Trocar regra mostra as opções e escolher fecha a lista", async () => {
    repo.listarRegras.mockResolvedValue([comGerencia, { ...REGRAS_SEED.house_antigo, id: "r-house", vigenciaInicio: "2020-01-01" }]);
    renderizar();
    buscar("1242");
    await screen.findByText(/Reserva 1242 carregada/);
    // a imobiliária do CV não indica a regra: é preciso escolher
    const grupo = await screen.findByRole("radiogroup", { name: "Regra" });
    fireEvent.click(within(grupo).getByRole("radio", { name: /HOUSE · corretor antigo/ }));
    await waitFor(() => expect(screen.queryByRole("radiogroup", { name: "Regra" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Trocar regra" }));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Regra" })).getByRole("radio", { name: /IMOB · até 5 vendas/ }));
    expect(await within(screen.getByRole("region", { name: "Regra" })).findByText(/IMOB · até 5 vendas/)).toBeTruthy();
  });

  it("o que veio da busca fica travado; o que veio vazio aceita digitação", async () => {
    renderizar();
    buscar("1242");
    await screen.findByDisplayValue("2.112,00");
    const valor = screen.getByLabelText(/^Valor de venda/) as HTMLInputElement;
    expect(valor.readOnly).toBe(true);
    fireEvent.change(valor, { target: { value: "10000000" } });
    expect(valor.value).toBe("352.000,00");
    expect((screen.getByLabelText(/^Cliente/) as HTMLInputElement).readOnly).toBe(true);
    expect((screen.getByLabelText(/^CNPJ/) as HTMLInputElement).readOnly).toBe(false);
  });

  it("durante a nova busca nada da reserva anterior fica na tela, e o que o CV não trouxe volta vazio", async () => {
    renderizar();
    buscar("1242");
    await screen.findByText(/Reserva 1242 carregada/);
    fireEvent.change(screen.getByLabelText(/^CNPJ/), { target: { value: "11.111.111/0001-11" } });
    let responder: (v: unknown) => void = () => {};
    cv.buscarVenda.mockImplementation(() => new Promise((r) => (responder = r)));
    buscar("1300");
    expect(screen.queryByText("Cliente do CV")).toBeNull();
    expect(screen.queryByRole("region", { name: "Regra" })).toBeNull();
    expect(screen.queryByText(/Reserva 1242 carregada/)).toBeNull();
    responder({ ...vendaDoCV, venda: { ...vendaDoCV.venda, idreserva: "1300", campos: { cliente: "Outro cliente" }, doCV: ["cliente"] } });
    await screen.findByText(/Reserva 1300 carregada/);
    expect((screen.getByLabelText(/^CNPJ/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/^Empreendimento/) as HTMLInputElement).value).toBe("");
  });

  it("a regra aplicada mostra por que foi escolhida, quando vale e quanto cada papel leva", async () => {
    renderizar();
    buscar("1242");
    await screen.findByText(/Reserva 1242 carregada/);
    const regra = within(screen.getByRole("region", { name: "Regra" }));
    expect(await regra.findByText("É a única regra de comissão vigente na data da venda.")).toBeTruthy();
    expect(regra.getByText("desde 01/01/2020")).toBeTruthy();
    expect(regra.getByText("Total sobre a venda")).toBeTruthy();
  });

  it("o botão voltar sai para a lista", () => {
    const onSair = vi.fn();
    renderizar({ onSair });
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos registros" }));
    expect(onSair).toHaveBeenCalledTimes(1);
  });

  it("falha ao ler as regras não vira 'não há regra', e dá para tentar de novo", async () => {
    repo.listarRegras.mockRejectedValue(new Error("sessão expirada"));
    renderizar();
    fireEvent.change(screen.getByLabelText("ID da reserva"), { target: { value: "1230" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText("Não consegui carregar as regras")).toBeTruthy();
    expect(screen.getByText(/sessão expirada/)).toBeTruthy();
    repo.listarRegras.mockResolvedValue([comGerencia]);
    fireEvent.click(screen.getByRole("button", { name: /Tentar de novo/ }));
    expect(await screen.findByText(/^IMOB · /)).toBeTruthy();
  });
});
