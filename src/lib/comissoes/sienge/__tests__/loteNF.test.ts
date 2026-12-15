import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  ordens: [] as unknown[],
  enviados: new Set<string>(),
  prepararPorOS: {} as Record<string, { titulos: unknown[]; bloqueios: string[]; jaEnviados: string[]; vencimento: string }>,
  enviarTituloSienge: vi.fn(),
  prepararEnvioOS: vi.fn(),
  pedirSubstituicao: vi.fn(),
}));

vi.mock("@/lib/comissoes/os/emissao", () => ({ listarOS: async () => m.ordens }));
vi.mock("../substituicao", () => ({ pedirSubstituicao: (...a: unknown[]) => m.pedirSubstituicao(...a) }));
vi.mock("../envioOS", () => ({
  listarDocumentosEnviados: async () => m.enviados,
  diaParaOS: async () => 10,
  prepararEnvioOS: (...a: unknown[]) => m.prepararEnvioOS(...a),
  enviarTituloSienge: (...a: unknown[]) => m.enviarTituloSienge(...a),
}));

import { criarLoteNF, listarPendentesNF } from "../loteNF";

const os = (numero: string, status = "gerada") => ({
  id: numero,
  numero,
  status,
  tipo: "comissao",
  venda_cv_id: "1242",
  regra_id: null,
  snapshot: { venda: { empreendimento: { valor: "Liv Primavera" }, bloco: { valor: "01" }, unidade: { valor: "305" } } },
});

const nf = (doc: string, nome = "Corretor Teste", valor = 1500) => ({
  rota: "titulo",
  empresaPagadora: { tipo: "MAD", codigo: 10 },
  credores: [{ nome, rotulo: "Corretor", valorCentavos: Math.round(valor * 100) }],
  payload: { documentNumber: doc, totalInvoiceAmount: valor, dueDate: "2026-11-10" },
  pendencias: [],
});

beforeEach(() => {
  m.ordens = [];
  m.enviados = new Set();
  m.enviarTituloSienge.mockReset();
  m.prepararEnvioOS.mockReset();
  m.pedirSubstituicao.mockReset().mockResolvedValue(true);
  m.prepararPorOS = {};
  m.prepararEnvioOS.mockImplementation(async (_d: unknown, o: { numero: string }) => m.prepararPorOS[o.numero] ?? { titulos: [], bloqueios: [], jaEnviados: [], vencimento: "2026-11-10" });
});

describe("lote de NF: o que está pendente", () => {
  it("lista as NF a criar das OS que já têm a PRC enviada", async () => {
    m.ordens = [os("OS-2026-00003")];
    m.enviados = new Set(["PRC2026-00003-101"]);
    m.prepararPorOS["OS-2026-00003"] = { titulos: [nf("OS2026-00003-101")], bloqueios: [], jaEnviados: [], vencimento: "2026-11-10" };
    const r = await listarPendentesNF();
    expect(r.linhas).toHaveLength(1);
    expect(r.linhas[0]).toMatchObject({
      chave: "OS2026-00003-101",
      documentoPRC: "PRC2026-00003-101",
      numeroOS: "OS-2026-00003",
      beneficiario: "Corretor Teste",
      empresa: "MAD",
      valorCentavos: 150000,
      empreendimento: "Liv Primavera",
    });
    expect(m.prepararEnvioOS).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ tipo: "nf" }));
  });

  it("OS sem PRC enviada, cancelada ou com a NF já criada ficam de fora", async () => {
    m.ordens = [os("OS-2026-00001"), os("OS-2026-00002", "cancelada"), os("OS-2026-00003")];
    m.enviados = new Set(["PRC2026-00002-101", "PRC2026-00003-101", "OS2026-00003-101"]);
    m.prepararPorOS["OS-2026-00003"] = { titulos: [], bloqueios: [], jaEnviados: ["OS2026-00003-101"], vencimento: "2026-11-10" };
    const r = await listarPendentesNF();
    expect(r.linhas).toEqual([]);
  });

  it("só entra a NF cujo beneficiário tem PRC enviada", async () => {
    m.ordens = [os("OS-2026-00003")];
    m.enviados = new Set(["PRC2026-00003-101"]);
    m.prepararPorOS["OS-2026-00003"] = { titulos: [nf("OS2026-00003-101"), nf("OS2026-00003-102", "Outro")], bloqueios: [], jaEnviados: [], vencimento: "2026-11-10" };
    const r = await listarPendentesNF();
    expect(r.linhas.map((l) => l.chave)).toEqual(["OS2026-00003-101"]);
  });

  it("mostra os bloqueios da OS (código do credor, empresa, centro de custo)", async () => {
    m.ordens = [os("OS-2026-00003")];
    m.enviados = new Set(["PRC2026-00003-101"]);
    m.prepararPorOS["OS-2026-00003"] = { titulos: [], bloqueios: ["Corretor (Fulano): não tem código de credor do Sienge cadastrado."], jaEnviados: [], vencimento: "2026-11-10" };
    const r = await listarPendentesNF();
    expect(r.bloqueios).toEqual([{ numeroOS: "OS-2026-00003", mensagens: ["Corretor (Fulano): não tem código de credor do Sienge cadastrado."] }]);
  });
});

describe("lote de NF: criação", () => {
  const linha = (doc: string) => ({ chave: doc, planejado: nf(doc) }) as never;

  it("cria um título por linha e segue depois de um erro", async () => {
    m.enviarTituloSienge
      .mockResolvedValueOnce({ documento: "OS2026-00003-101", ok: true, mensagem: "Criado." })
      .mockResolvedValueOnce({ documento: "OS2026-00003-102", ok: false, mensagem: "O Sienge recusou." })
      .mockResolvedValueOnce({ documento: "OS2026-00003-103", ok: true, mensagem: "Criado." });
    const progresso: number[] = [];
    const r = await criarLoteNF([linha("OS2026-00003-101"), linha("OS2026-00003-102"), linha("OS2026-00003-103")], (parcial) => progresso.push(parcial.length));
    expect(m.enviarTituloSienge).toHaveBeenCalledTimes(3);
    expect(r.map((x) => x.ok)).toEqual([true, false, true]);
    expect(r.map((x) => x.chave)).toEqual(["OS2026-00003-101", "OS2026-00003-102", "OS2026-00003-103"]);
    expect(progresso).toEqual([1, 2, 3]);
    // Só as NF criadas põem a substituição da PRC na fila.
    expect(m.pedirSubstituicao).toHaveBeenCalledTimes(2);
  });

  it("se a fila falhar, a NF continua criada e a mensagem avisa", async () => {
    m.enviarTituloSienge.mockResolvedValue({ documento: "OS2026-00003-101", ok: true, mensagem: "Criado." });
    m.pedirSubstituicao.mockRejectedValue(new Error("sem conexão"));
    const [r] = await criarLoteNF([linha("OS2026-00003-101")]);
    expect(r.ok).toBe(true);
    expect(r.mensagem).toMatch(/não entrou na fila \(sem conexão\)/);
  });

  it("lote vazio não chama o Sienge", async () => {
    expect(await criarLoteNF([])).toEqual([]);
    expect(m.enviarTituloSienge).not.toHaveBeenCalled();
  });
});
