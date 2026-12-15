import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import { REGRA_EXEMPLO } from "@/lib/comissoes/os/exemplo";
import NovaVenda from "../NovaVenda";

const auth = vi.hoisted(() => ({ atual: {} as Record<string, unknown> }));
const repo = vi.hoisted(() => ({ listarRegras: vi.fn(), lerConfiguracoes: vi.fn() }));
const ajustes = vi.hoisted(() => ({ listarAjustes: vi.fn(), salvarAjustes: vi.fn() }));
const pdf = vi.hoisted(() => ({ gerarArquivoPDF: vi.fn(), baixarArquivo: vi.fn(), nomeArquivoOS: vi.fn(() => "os.pdf") }));
const emissao = vi.hoisted(() => ({ buscarOSAtiva: vi.fn(), cancelarOS: vi.fn(), emitirOS: vi.fn(), enviarPDF: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));

vi.mock("@/lib/comissoes/acesso", () => ({ useAcessoComissoes: () => { const a = (auth.atual as { autorizacao?: { perfil?: string; email?: string } | null })?.autorizacao; const admin = a?.perfil === "admin"; return { lancar: !!a, enviar: admin, configurar: admin, verProprias: false, email: a?.email ?? "", idCorretorCv: null, carregando: false }; } }));
vi.mock("@/lib/comissoes/regras/repositorio", () => repo);
vi.mock("@/lib/comissoes/os/ajustes", () => ajustes);
vi.mock("@/components/comissoes/os/baixarPDF", () => pdf);
vi.mock("@/components/comissoes/os/PreviaOS", () => ({ default: () => <div data-testid="previa">prévia</div> }));
const cv = vi.hoisted(() => ({
  buscarVenda: vi.fn(),
  ErroCV: class ErroCV extends Error {
    constructor(
      public codigo: string,
      m: string,
    ) {
      super(m);
    }
  },
}));
vi.mock("@/lib/comissoes/cv/cliente", () => cv);
vi.mock("@/lib/comissoes/os/emissao", () => emissao);
const sienge = vi.hoisted(() => ({ enviarPRCsDaOS: vi.fn() }));
vi.mock("@/lib/comissoes/sienge/envioOS", async (orig) => ({ ...(await orig<object>()), enviarPRCsDaOS: sienge.enviarPRCsDaOS }));
vi.mock("sonner", () => ({ toast }));

/** Reserva do CV sem dados (o teste preenche a venda à mão na tela) e sem comissões no CV: valem as da regra Domma. */
const reservaVazia = {
  achou: true,
  mensagem: "",
  avisos: [],
  pessoas: [],
  brutos: { comissoes: [] },
  venda: { idreserva: "1230", campos: {}, doCV: [], calculados: [], faltando: [], series: [], avisos: [] },
};

/** Abre a tela; com `buscar`, digita o ID da reserva e espera ela carregar. */
async function renderizar({ buscar = true } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NovaVenda />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  if (buscar) {
    fireEvent.change(screen.getByLabelText("ID da reserva"), { target: { value: "1230" } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }));
    await screen.findByText(/Reserva 1230 carregada/);
  }
  return r;
}

const preencher = (rotulo: string, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

/** Tudo fica numa tela só: só espera o rodapé com o total. */
async function irParaOS() {
  await waitFor(() => expect(screen.queryByText("Total da OS")).toBeTruthy());
}

/** Corrige a venda à mão (em "Corrigir dados da venda e da SPE"). */
async function preencherVenda() {
  preencher("Empreendimento", "Liv Primavera");
  preencher("Bloco", "01");
  preencher("Unidade", "305");
  preencher("Cliente", "Cliente Exemplo");
  preencher("Imobiliária", "Imobiliária Exemplo");
  preencher("Corretor(a)", "Corretor Exemplo");
  preencher("Valor de venda", "35200000");
  preencher("Valor do ato", "200000");
}

/** Preenche a SPE (rodapé da OS). */
function preencherSPE() {
  preencher("Razão social", "SPE Exemplo Ltda");
  preencher("CNPJ", "48.519.392/0001-26");
  preencher("Endereço", "Estrada Exemplo, s/n");
}

/** Lista "Falta para gerar a OS" (vazia quando não falta nada). */
const pendencias = () => screen.queryByRole("region", { name: "Falta para gerar" }) ?? document.createElement("div");
const valorDe = (texto: string) => screen.findByDisplayValue(texto);

async function preencherBeneficiario(rotulo: string, nome: string, cpf: string) {
  fireEvent.click(screen.getByRole("button", { name: `Editar ${rotulo}` }));
  const dialogo = await screen.findByRole("dialog");
  fireEvent.change(within(dialogo).getByLabelText("Nome"), { target: { value: nome } });
  fireEvent.change(within(dialogo).getByLabelText("CPF/CNPJ"), { target: { value: cpf } });
  fireEvent.change(within(dialogo).getByLabelText("Chave Pix"), { target: { value: `pix-${nome}` } });
  fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

async function osCompleta() {
  await renderizar();
  await preencherVenda();
  await valorDe("14.784,00");
  await preencherBeneficiario("Viabilizador", "Viab", "111.111.111-11");
  await preencherBeneficiario("Gerência Domma", "Gerente", "222.222.222-22");
  await preencherBeneficiario("Coordenador(a)", "Coord", "333.333.333-33");
  await preencherBeneficiario("Diretor(a) House Carolina Salgado", "Diretor", "444.444.444-44");
  await preencherBeneficiario("Diretor(a) de Vendas Yuri Ricardo Salvador", "Yuri", "555.555.555-55");
  await irParaOS();
  preencherSPE();
  await waitFor(() => expect(screen.queryByRole("region", { name: "Falta para gerar" })).toBeNull());
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  auth.atual = { autorizacao: { email: "x@exemplo.com", perfil: "operador", tipo_padrao: "comissao" } };
  repo.listarRegras.mockResolvedValue([{ ...REGRA_EXEMPLO, vigenciaInicio: "2020-01-01" }]);
  repo.lerConfiguracoes.mockResolvedValue({ diretor_vendas: "", diretor_financeiro: "", aviso: "" });
  ajustes.listarAjustes.mockResolvedValue([
    { documento: "55555555555", campo: "nome", valor: "Diretor Salvo" },
    { documento: "55555555555", campo: "pix", valor: "pix-salvo" },
  ]);
  ajustes.salvarAjustes.mockResolvedValue(undefined);
  emissao.buscarOSAtiva.mockResolvedValue(null);
  cv.buscarVenda.mockResolvedValue(reservaVazia);
  emissao.emitirOS.mockResolvedValue({ id: "os-1", numero: "OS-2026-00001", pdf_salvo: false });
  emissao.enviarPDF.mockResolvedValue(undefined);
  emissao.cancelarOS.mockResolvedValue({});
  pdf.gerarArquivoPDF.mockResolvedValue(new Blob(["%PDF"]));
});
afterEach(cleanup);

// Estes casos descrevem o fluxo com a PRC, hoje desligada: continuam valendo para quando ela voltar.
vi.mock("@/lib/comissoes/sienge/prc", () => ({ PRC_LIGADA: true }));

describe("tela de OS (reserva corrigida à mão)", () => {
  it("aplica a única regra vigente e calcula a comissão da imobiliária", async () => {
    await renderizar();
    await preencherVenda();
    expect(await valorDe("14.784,00")).toBeTruthy();
    expect(screen.getByText(/^IMOB · /)).toBeTruthy(); // a regra aplicada aparece como etiqueta
  });

  it("lista um beneficiário por papel e as pendências de pagamento", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    const lista = within(screen.getByRole("region", { name: "Beneficiários" }));
    expect(lista.getAllByText("Sem nome")).toHaveLength(3); // viabilizador, gerência, coordenador (o diretor já vem fixo: Carolina Salgado)
    expect(within(pendencias()).getByText("Viabilizador: informe o nome.")).toBeTruthy();
  });

  it("o destinatário principal (imobiliária) aparece primeiro na lista de recebedores, sem botão de excluir", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    const lista = within(screen.getByRole("region", { name: "Beneficiários" }));
    const itens = lista.getAllByRole("listitem");
    expect(within(itens[0]).getByText("Imobiliária Exemplo")).toBeTruthy();
    expect(within(itens[0]).getByText(/destinatário da OS/)).toBeTruthy();
    expect(within(itens[0]).getByDisplayValue("14.784,00")).toBeTruthy(); // o valor é um campo editável
    expect(within(itens[0]).queryByRole("button", { name: /Remover/ })).toBeNull();
    // os dados de pagamento dele não travam a geração
    await irParaOS();
    expect(within(pendencias()).queryByText(/Imobiliária: informe/)).toBeNull();
  });

  it("qualquer comissão pode ser tirada da OS (mesmo sendo a única do papel) e dá para desfazer", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    const lista = () => within(screen.getByRole("region", { name: "Beneficiários" }));

    fireEvent.click(lista().getByRole("button", { name: "Remover Viabilizador" }));
    expect(lista().getByText("Removidos desta OS")).toBeTruthy();
    expect(lista().queryByRole("button", { name: "Editar Viabilizador" })).toBeNull();
    await irParaOS();
    expect(within(pendencias()).queryByText("Viabilizador: informe o nome.")).toBeNull(); // não pesa mais na OS

    fireEvent.click(lista().getByRole("button", { name: "Desfazer a remoção de Viabilizador" }));
    expect(lista().queryByText("Removidos desta OS")).toBeNull();
    expect(lista().getByRole("button", { name: "Editar Viabilizador" })).toBeTruthy();
    await irParaOS();
    expect(within(pendencias()).getByText("Viabilizador: informe o nome.")).toBeTruthy();
  });

  it("salvar os dados de um beneficiário avisa que da próxima vez ele já vem preenchido", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    await preencherBeneficiario("Viabilizador", "Viab", "111.111.111-11");
    await waitFor(() => expect(ajustes.salvarAjustes).toHaveBeenCalledWith("111.111.111-11", expect.objectContaining({ nome: "Viab", pix: "pix-Viab" })));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/já vem preenchida/)));
  });

  it("editar um beneficiário salva os dados por CPF e resolve a pendência", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    fireEvent.click(screen.getByRole("button", { name: "Editar Viabilizador" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Nome"), { target: { value: "Viabilizador Exemplo" } });
    fireEvent.change(within(dialogo).getByLabelText("CPF/CNPJ"), { target: { value: "111.111.111-11" } });
    fireEvent.change(within(dialogo).getByLabelText("Chave Pix"), { target: { value: "viab@exemplo.com" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));

    await waitFor(() => expect(ajustes.salvarAjustes).toHaveBeenCalledTimes(1));
    expect(ajustes.salvarAjustes.mock.calls[0][0]).toBe("111.111.111-11");
    expect(ajustes.salvarAjustes.mock.calls[0][1]).toMatchObject({ nome: "Viabilizador Exemplo", pix: "viab@exemplo.com" });
    expect(screen.getByText("Viabilizador Exemplo")).toBeTruthy();
    await irParaOS();
    expect(within(pendencias()).queryByText(/Viabilizador/)).toBeNull();
  });

  it("CPF já conhecido preenche os dados salvos", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    await waitFor(() => expect(ajustes.listarAjustes).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Editar Viabilizador" }));
    const dialogo = await screen.findByRole("dialog");
    const doc = within(dialogo).getByLabelText("CPF/CNPJ");
    fireEvent.change(doc, { target: { value: "555.555.555-55" } });
    fireEvent.blur(doc);
    expect((within(dialogo).getByLabelText("Nome") as HTMLInputElement).value).toBe("Diretor Salvo");
    expect((within(dialogo).getByLabelText("Chave Pix") as HTMLInputElement).value).toBe("pix-salvo");
  });

  it("permite um segundo coordenador, cada um com o valor do papel", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar outra pessoa como Coordenador(a)" }));
    const lista = within(screen.getByRole("region", { name: "Beneficiários" }));
    expect(lista.getAllByDisplayValue("528,00")).toHaveLength(2);
    expect(lista.getAllByRole("button", { name: /Remover Coordenador/ })).toHaveLength(2);
  });

  it("o valor da comissão de cada beneficiário pode ser alterado, e voltar ao da regra", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    const lista = () => within(screen.getByRole("region", { name: "Beneficiários" }));
    const campo = () => lista().getByLabelText("Valor da comissão de Gerência Domma") as HTMLInputElement;
    expect(campo().value).toBe("2.112,00"); // 0,6% de R$ 352.000
    expect(lista().queryByText(/Restaurar valor/)).toBeNull();

    fireEvent.change(campo(), { target: { value: "300000" } });
    expect(campo().value).toBe("3.000,00");
    expect(lista().getByText(/regra Domma: R\$\s2\.112,00/)).toBeTruthy(); // a regra fica como referência
    expect(screen.getAllByText(/R\$\s2\.112,00/).length).toBeGreaterThan(0);


    fireEvent.click(lista().getByRole("button", { name: "Restaurar o valor de Gerência Domma" }));
    expect(campo().value).toBe("2.112,00");
    expect(lista().queryByText(/Restaurar valor/)).toBeNull();
  });

  it("alterar o valor do destinatário principal muda o valor da OS", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    const campo = screen.getByLabelText("Valor da comissão de Imobiliária Imobiliária Exemplo") as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "1000000" } });
    expect(campo.value).toBe("10.000,00");
  });

  it("Gerar OS fica bloqueado enquanto houver pendências", async () => {
    await renderizar();
    await preencherVenda();
    await valorDe("14.784,00");
    await irParaOS();
    expect((screen.getByRole("button", { name: "Gerar OS" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("gera a OS: emite com o snapshot, baixa o PDF numerado e envia ao Storage", async () => {
    await osCompleta();
    fireEvent.click(screen.getByRole("button", { name: "Gerar OS" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("OS-2026-00001")));
    const [dadosEmitidos, regraId] = emissao.emitirOS.mock.calls[0];
    expect(dadosEmitidos.vendaChave).toBe("liv-primavera|1|305");
    expect(dadosEmitidos.beneficiarios).toHaveLength(5); // viabilizador, gerência, coordenador, diretor e diretor de vendas (Yuri)
    expect(regraId).toBe("regra-liv");
    // o registro da OS guarda o ID da reserva
    expect(emissao.emitirOS.mock.calls[0][2]).toBe("1230");
    expect(pdf.gerarArquivoPDF).toHaveBeenCalledWith(expect.objectContaining({ vendaChave: dadosEmitidos.vendaChave }), "OS-2026-00001");
    expect(pdf.baixarArquivo).toHaveBeenCalledTimes(1);
    expect(emissao.enviarPDF).toHaveBeenCalledTimes(1);
    // depois de gerar: atalho para o registro e para a próxima reserva
    expect(await screen.findByRole("button", { name: /Abrir o registro/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Próxima reserva" })).toBeTruthy();
  });

  it("administrador: um clique gera a OS e envia as PRCs ao Sienge, depois de confirmar", async () => {
    auth.atual = { autorizacao: { email: "x@exemplo.com", perfil: "admin", tipo_padrao: "comissao" } };
    sienge.enviarPRCsDaOS.mockResolvedValue({ estado: "enviado", resultados: [{}, {}, {}, {}, {}, {}], bloqueios: [] });
    await osCompleta();
    expect(screen.getByRole("button", { name: "Só gerar a OS" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Gerar OS e enviar PRC ao Sienge" }));
    // a confirmação diz quantas PRCs e o total; nada foi feito ainda
    expect(screen.getByText(/Vou gerar a OS e criar/)).toBeTruthy();
    expect(emissao.emitirOS).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(sienge.enviarPRCsDaOS).toHaveBeenCalledTimes(1));
    expect(sienge.enviarPRCsDaOS.mock.calls[0][0]).toEqual({ numero: "OS-2026-00001", regra_id: "regra-liv", venda_cv_id: "1230" });
    expect(await screen.findByText(/OS-2026-00001 gerada e 6 PRCs criadas no Sienge/)).toBeTruthy();
  });

  it("administrador: Só gerar a OS não envia nada ao Sienge", async () => {
    auth.atual = { autorizacao: { email: "x@exemplo.com", perfil: "admin", tipo_padrao: "comissao" } };
    await osCompleta();
    fireEvent.click(screen.getByRole("button", { name: "Só gerar a OS" }));
    await waitFor(() => expect(emissao.emitirOS).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/A PRC fica para enviar no registro/)).toBeTruthy();
    expect(sienge.enviarPRCsDaOS).not.toHaveBeenCalled();
  });

  it("OS duplicada pede motivo, cancela a anterior e gera a nova", async () => {
    emissao.buscarOSAtiva.mockResolvedValue({ id: "os-antiga", numero: "OS-2026-00000", criado_em: "2026-11-01T10:00:00Z" });
    await osCompleta();
    fireEvent.click(screen.getByRole("button", { name: "Gerar OS" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("OS-2026-00000")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar a anterior e gerar nova" }));
    expect(await within(dialogo).findByText("Informe o motivo.")).toBeTruthy();
    expect(emissao.emitirOS).not.toHaveBeenCalled();

    fireEvent.change(within(dialogo).getByLabelText("Motivo do cancelamento"), { target: { value: "desconto corrigido" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar a anterior e gerar nova" }));
    await waitFor(() => expect(emissao.emitirOS).toHaveBeenCalledTimes(1));
    expect(emissao.cancelarOS).toHaveBeenCalledWith("os-antiga", "desconto corrigido");
  });

  it("se o Storage falhar, avisa para reenviar pelo histórico", async () => {
    emissao.enviarPDF.mockRejectedValue(new Error("fora do ar"));
    await osCompleta();
    fireEvent.click(screen.getByRole("button", { name: "Gerar OS" }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("Reenviar PDF")));
    expect(pdf.baixarArquivo).toHaveBeenCalledTimes(1);
  });



  describe("regras IMOB e HOUSE", () => {
    const regrasDasDuas = () => [
      { ...REGRAS_SEED.imob_ate_5, id: "r-imob" },
      { ...REGRAS_SEED.house_antigo, id: "r-house" },
    ];

    it("mostra a escolha da regra com IMOB e HOUSE juntas, sem depender do campo Canal", async () => {
      repo.listarRegras.mockResolvedValue(regrasDasDuas());
      await renderizar();
      // duas regras vigentes (uma de cada canal): é preciso escolher, e o canal inicial (IMOB) não esconde a HOUSE
      const grupo = await screen.findByRole("radiogroup", { name: "Regra" });
      // sem escolher a regra não dá para gerar, e a lista do que falta diz o motivo
      expect((screen.getByRole("button", { name: "Gerar OS" }) as HTMLButtonElement).disabled).toBe(true);
      expect(within(pendencias()).getByText(/Escolha a regra/)).toBeTruthy();
      // as opções ficam todas à vista, cada uma com o total de percentuais
      const opcoes = within(grupo).getAllByRole("radio");
      expect(opcoes.map((o) => o.textContent)).toEqual([
        expect.stringContaining("HOUSE · corretor antigo"),
        expect.stringContaining("IMOB · até 5 vendas"),
      ]);
      expect(opcoes[0].textContent).toContain("4,15%");
    });

    it("escolher a regra HOUSE troca o canal, e o corretor vira o destinatário; a imobiliária continua no campo", async () => {
      repo.listarRegras.mockResolvedValue(regrasDasDuas());
      await renderizar();
      fireEvent.click(await screen.findByRole("radio", { name: /HOUSE · corretor antigo/ }));
      await waitFor(() => expect(screen.getByLabelText(/^Imobiliária/)).toBeTruthy());
      fireEvent.change(await screen.findByLabelText("Valor de venda"), { target: { value: "35200000" } });
      expect(await valorDe("8.800,00")).toBeTruthy(); // 2,5% de R$ 352.000 (corretor, destinatário principal)
      expect(screen.getByText(/HOUSE · corretor antigo/)).toBeTruthy(); // a etiqueta da regra muda
    });
  });



  describe("rascunho automático", () => {
    const chave = "dommapay:rascunho-os:v1:x@exemplo.com";

    it("ao sair da tela e voltar, o que foi preenchido continua lá", async () => {
      const primeira = await await renderizar();
      preencher("Empreendimento", "Liv Primavera");
      preencher("Bloco", "01");
      preencher("Cliente", "Cliente Exemplo");
      preencher("Valor de venda", "35200000");
      primeira.unmount(); // sair da página
      expect(localStorage.getItem(chave)).not.toBeNull();

      await renderizar({ buscar: false }); // voltar
      expect((screen.getByLabelText("Empreendimento") as HTMLInputElement).value).toBe("Liv Primavera");
      expect((screen.getByLabelText("Bloco") as HTMLInputElement).value).toBe("01");
      expect((screen.getByLabelText("Cliente") as HTMLInputElement).value).toBe("Cliente Exemplo");
      expect((screen.getByLabelText("Valor de venda") as HTMLInputElement).value).toBe("352.000,00");
    });

    it("também guarda sozinho, depois de meio segundo, sem precisar sair da tela", async () => {
      await renderizar();
      preencher("Cliente", "Cliente Exemplo");
      await waitFor(() => expect(localStorage.getItem(chave)).toContain("Cliente Exemplo"), { timeout: 2000 });
    });


    it("não restaura nada quando não havia o que guardar", async () => {
      const primeira = await renderizar({ buscar: false });
      primeira.unmount();
      expect(localStorage.getItem(chave)).toBeNull();
      await renderizar({ buscar: false });
      expect(screen.getByText(/Digite o ID da reserva e aperte Enter/)).toBeTruthy();
      expect(screen.queryByLabelText("Cliente")).toBeNull();
    });

    it("gerar a OS mantém a venda aberta (o rascunho não é apagado)", async () => {
      await osCompleta();
      await waitFor(() => expect(localStorage.getItem(chave)).not.toBeNull(), { timeout: 2000 });
      fireEvent.click(screen.getByRole("button", { name: "Gerar OS" }));
      await waitFor(() => expect(toast.success).toHaveBeenCalled());
      expect(localStorage.getItem(chave)).not.toBeNull();
    });

    it("cada usuário tem o seu rascunho", async () => {
      const a = await await renderizar();
      preencher("Cliente", "Cliente da Ingrid");
      a.unmount();
      auth.atual = { autorizacao: { email: "yasmin@exemplo.com", perfil: "operador", tipo_padrao: "premio" } };
      await renderizar({ buscar: false });
      expect(screen.queryByLabelText("Cliente")).toBeNull(); // nada do rascunho da outra pessoa
    });
  });

  it("sem regra vigente, avisa e mostra a pendência", async () => {
    repo.listarRegras.mockResolvedValue([]);
    await renderizar();
    expect(await screen.findByText(/Não há regra de comissão vigente/)).toBeTruthy();
    // sem regra, não deixa gerar e diz o motivo
    expect((screen.getByRole("button", { name: "Gerar OS" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(pendencias()).getByText("Não há regra vigente para este tipo e data.")).toBeTruthy();
  });
});
