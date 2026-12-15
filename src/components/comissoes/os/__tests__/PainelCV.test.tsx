import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render as renderizar, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { entradaExemplo } from "@/lib/comissoes/os/exemplo";
import { montarDadosOS } from "@/lib/comissoes/os/montar";
import type { Pessoa } from "@/lib/comissoes/os/tipos";
import { ENVIO_CV_PADRAO } from "@/lib/comissoes/config/definicoes";

const cliente = vi.hoisted(() => ({ lerComissoesV3: vi.fn(), criarComissaoV3: vi.fn() }));
const config = vi.hoisted(() => ({ lerEnvioCV: vi.fn() }));
vi.mock("@/lib/comissoes/cv/cliente", () => cliente);
vi.mock("@/lib/comissoes/config/repositorio", () => config);

import { PainelCV } from "../PainelCV";

const render = (ui: ReactElement) => renderizar(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const doCV = (p: Pessoa, para: string, quem: string): Pessoa => ({ ...p, cv: { para, quem } });
const linhaIR = { ativo: "S", para: "IR", quem: 77, idimobiliaria: 77 };

function dadosDaOS() {
  const e = entradaExemplo();
  return montarDadosOS({
    ...e,
    pessoas: {
      viabilizador: [doCV(e.pessoas.viabilizador[0], "UA", "7")],
      gerenciaDomma: [doCV(e.pessoas.gerenciaDomma[0], "UA", "153")],
      coordenador: [e.pessoas.coordenador[0]], // sem código no CV
      diretor: e.pessoas.diretor,
    },
  });
}

const existente = (para: string, quem: string, valorCentavos: number) => ({ id: 1, para, quem, valorCentavos, descricao: "", formaPagamento: "PI12" });

afterEach(cleanup);

beforeEach(() => {
  cliente.lerComissoesV3.mockReset();
  cliente.criarComissaoV3.mockReset();
  config.lerEnvioCV.mockReset();
  config.lerEnvioCV.mockResolvedValue(ENVIO_CV_PADRAO);
});

describe("PainelCV (aplicar comissões no CV)", () => {
  it("só lê o CV quando clicam em conferir, e mostra o que é novo, igual e diferente", async () => {
    const os = dadosDaOS();
    const viab = os.beneficiarios.find((b) => b.papel === "viabilizador")!.valorRegraCentavos;
    cliente.lerComissoesV3.mockResolvedValue([existente("UA", "7", viab), existente("UA", "153", 1)]);
    render(<PainelCV idReserva="1242" dados={os} comissoesCV={[linhaIR] as never} />);
    expect(cliente.lerComissoesV3).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Conferir com o CV" }));
    await screen.findByText("Já está no CV");
    expect(cliente.lerComissoesV3).toHaveBeenCalledWith("1242");
    expect(screen.getByText(/Valor diferente no CV/)).toBeTruthy();
    expect(screen.getByText("Será criada no CV")).toBeTruthy();
    // pessoas sem código no CV não são enviadas e aparecem num aviso
    expect(screen.getByText(/Não dá para enviar estas pessoas ao CV/)).toBeTruthy();
  });

  it("não envia nada sem confirmar; ao confirmar cria só a linha nova, com os valores fixos da Domma", async () => {
    const os = dadosDaOS();
    const viab = os.beneficiarios.find((b) => b.papel === "viabilizador")!.valorRegraCentavos;
    const gerente = os.beneficiarios.find((b) => b.papel === "gerenciaDomma")!.valorRegraCentavos;
    // a imobiliária e o viabilizador já estão no CV; só o gerente é novo
    cliente.lerComissoesV3.mockResolvedValue([existente("IR", "77", os.principal.valorRegraCentavos), existente("UA", "7", viab)]);
    cliente.criarComissaoV3.mockResolvedValue({ ok: true, status: 201, id: 555, mensagem: "Criada no CV." });
    render(<PainelCV idReserva="1242" dados={os} comissoesCV={[linhaIR] as never} />);

    fireEvent.click(screen.getByRole("button", { name: "Conferir com o CV" }));
    const enviar = await screen.findByRole("button", { name: "Enviar 1 comissão ao CV" });
    fireEvent.click(enviar);
    expect(cliente.criarComissaoV3).not.toHaveBeenCalled(); // pede confirmação antes

    const dialogo = await screen.findByRole("dialog");    expect(within(dialogo).getByText(/grava de verdade/)).toBeTruthy();
    cliente.lerComissoesV3.mockResolvedValue([existente("IR", "77", os.principal.valorRegraCentavos), existente("UA", "7", viab), existente("UA", "153", gerente)]);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar e enviar" }));

    await waitFor(() => expect(cliente.criarComissaoV3).toHaveBeenCalledTimes(1));
    const [reserva, corpo] = cliente.criarComissaoV3.mock.calls[0];
    expect(reserva).toBe("1242");
    expect(corpo).toMatchObject({
      para: "UA",
      quem: "153",
      valor: (gerente / 100).toFixed(2), // o CV recebe decimal (ex.: "1728.00")
      comissaoTipo: "C",
      tipoValor: "V",
      comissaoPagamentoTipo: "VGV",
      comissaoJuros: false,
      enviarPagadoria: false,
      formaPagamento: "PI12",
      pagoPelaCondicaoReserva: true,
      contrato: true,
      idindexadorSiengeComissao: 1,
      enviarErp: false,
    });
    await screen.findByText(/Nada novo para enviar/);
  });

  it("envia com os parâmetros configurados (aba CV de Configurações) e mostra isso na confirmação", async () => {
    const os = dadosDaOS();
    config.lerEnvioCV.mockResolvedValue({ ...ENVIO_CV_PADRAO, formaPagamento: "TED", enviarErp: true });
    cliente.lerComissoesV3.mockResolvedValue([]);
    cliente.criarComissaoV3.mockResolvedValue({ ok: true, status: 201, id: 1, mensagem: "Criada no CV." });
    render(<PainelCV idReserva="1242" dados={os} comissoesCV={[linhaIR] as never} />);

    fireEvent.click(screen.getByRole("button", { name: "Conferir com o CV" }));
    expect(await screen.findByText(/Forma de pagamento: TED/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /^Enviar \d+ comissões ao CV$/ }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText(/ERP: sim/)).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar e enviar" }));
    await waitFor(() => expect(cliente.criarComissaoV3).toHaveBeenCalled());
    expect(cliente.criarComissaoV3.mock.calls[0][1]).toMatchObject({ formaPagamento: "TED", enviarErp: true });
  });

  it("sem conseguir ler as configurações de envio, bloqueia o envio", async () => {
    config.lerEnvioCV.mockRejectedValue(new Error("sem acesso"));
    cliente.lerComissoesV3.mockResolvedValue([]);
    render(<PainelCV idReserva="1242" dados={dadosDaOS()} comissoesCV={[linhaIR] as never} />);
    fireEvent.click(screen.getByRole("button", { name: "Conferir com o CV" }));
    const botao = (await screen.findByRole("button", { name: /^Enviar \d+ comissões ao CV$/ })) as HTMLButtonElement;
    await waitFor(() => expect(screen.getByText(/envio está bloqueado/)).toBeTruthy());
    expect(botao.disabled).toBe(true);
    expect(cliente.criarComissaoV3).not.toHaveBeenCalled();
  });

  it("para no primeiro erro de permissão (403) e mostra a mensagem", async () => {
    const os = dadosDaOS();
    cliente.lerComissoesV3.mockResolvedValue([]);
    cliente.criarComissaoV3.mockResolvedValue({ ok: false, status: 403, id: null, mensagem: "O CV não permitiu criar a comissão (403): falta permissão." });
    render(<PainelCV idReserva="1242" dados={os} comissoesCV={[linhaIR] as never} />);

    fireEvent.click(screen.getByRole("button", { name: "Conferir com o CV" }));
    fireEvent.click(await screen.findByRole("button", { name: /^Enviar \d+ comissões ao CV$/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirmar e enviar" }));

    await waitFor(() => expect(cliente.criarComissaoV3).toHaveBeenCalledTimes(1)); // não insiste nas demais
    expect((await screen.findAllByText(/O CV não permitiu criar a comissão \(403\)/)).length).toBeGreaterThan(0);
  });

  it("mostra o erro quando não consegue ler as comissões da reserva", async () => {
    cliente.lerComissoesV3.mockRejectedValue(new Error("O CV recusou o login v3."));
    render(<PainelCV idReserva="1242" dados={dadosDaOS()} comissoesCV={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Conferir com o CV" }));
    expect((await screen.findByRole("alert")).textContent).toContain("O CV recusou o login v3.");
  });
});
