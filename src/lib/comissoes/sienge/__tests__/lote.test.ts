import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  config: new Map<string, string>(),
  listarAprovacoes: vi.fn(),
  listarOS: vi.fn(),
  prepararEnvioOS: vi.fn(),
  enviarTituloSienge: vi.fn(),
  anexarOSNoTitulo: vi.fn(),
}));

vi.mock("@/lib/comissoes/banco", () => ({
  banco: {
    from: () => {
      let chave = "";
      let prefixo = "";
      const linhas = () => [...m.config].filter(([c]) => c.startsWith(prefixo)).map(([c, valor]) => ({ chave: c, valor }));
      const q = {
        select: () => q,
        like: (_c: string, v: string) => ((prefixo = v.replace(/%$/, "")), Promise.resolve({ data: linhas(), error: null })),
        eq: (_c: string, v: string) => ((chave = v), q),
        maybeSingle: () => Promise.resolve({ data: m.config.has(chave) ? { valor: m.config.get(chave) } : null, error: null }),
        upsert: (l: { chave: string; valor: string } | { chave: string; valor: string }[]) => {
          for (const x of Array.isArray(l) ? l : [l]) m.config.set(x.chave, x.valor);
          return Promise.resolve({ error: null });
        },
      };
      return q;
    },
  },
}));
vi.mock("@/lib/comissoes/aprovacao/cliente", () => ({ listarAprovacoes: m.listarAprovacoes }));
vi.mock("@/lib/comissoes/os/emissao", () => ({ listarOS: m.listarOS }));
vi.mock("@/lib/comissoes/config/repositorio", () => ({ lerParametros: async () => ({ sienge_dia_pagamento: "10" }) }));
vi.mock("../anexo", () => ({ anexarOSNoTitulo: m.anexarOSNoTitulo }));
vi.mock("../envioOS", () => ({
  prepararEnvioOS: m.prepararEnvioOS,
  enviarTituloSienge: m.enviarTituloSienge,
  listarDocumentosEnviados: async () => new Set([...m.config.keys()].filter((c) => c.startsWith("sienge_titulo_")).map((c) => c.slice("sienge_titulo_".length))),
}));

import { gerarTituloDoLote, listarAPagar } from "../lote";

const campo = (valor: string) => ({ valor });
const ordem = (n: number, empreendimento = "Liv Primavera") => ({
  id: `os-${n}`,
  numero: `OS-2026-0000${n}`,
  status: "gerada",
  venda_cv_id: String(n),
  snapshot: { venda: { empreendimento: campo(empreendimento), cliente: campo(`Cliente ${n}`), bloco: campo("1"), unidade: campo(`10${n}`) } },
});
const titulo = (n: number, credor: number, nome: string, valorCentavos: number, centro = 5) => ({
  rota: "titulo",
  empresaPagadora: { tipo: "MAD", codigo: 1 },
  credores: [{ nome, rotulo: "Corretor", valorCentavos }],
  payload: { creditorId: credor, debtorId: 1, documentNumber: `OS2026-0000${n}-${credor}`, totalInvoiceAmount: valorCentavos / 100, budgetCategories: [{ costCenterId: centro }] },
  pendencias: [],
});

const aprovadas = (...ids: number[]) => m.listarAprovacoes.mockResolvedValue({ itens: ids.map((n) => ({ osId: `os-${n}`, estado: { situacao: "aprovada" } })) });

beforeEach(() => {
  m.config.clear();
  vi.clearAllMocks();
  const ordens = [1, 2, 3, 4, 5].map((n) => ordem(n));
  m.listarOS.mockResolvedValue(ordens);
  aprovadas(1, 2, 3, 4, 5);
  m.prepararEnvioOS.mockImplementation(async (_d: unknown, o: { numero: string }) => {
    const n = Number(o.numero.slice(-1));
    const todos = [titulo(n, 101, "Carlos Corretor", 300000), titulo(n, 202, "Joana Gerente", 100000)];
    return { titulos: todos.filter((t) => !m.config.has(`sienge_titulo_${t.payload.documentNumber}`)), bloqueios: [] };
  });
  m.enviarTituloSienge.mockImplementation(async (p: { payload: { documentNumber: string } }) => {
    m.config.set(`sienge_titulo_${p.payload.documentNumber}`, JSON.stringify({ id: 9001, issueDate: "2026-12-10" }));
    return { documento: p.payload.documentNumber, ok: true, mensagem: "Criado." };
  });
  m.anexarOSNoTitulo.mockResolvedValue({ ok: true, mensagem: "" });
});

describe("título em lote por beneficiário e empreendimento", () => {
  it("cinco vendas do mesmo empreendimento viram um título por pessoa, com a soma", async () => {
    const r = await listarAPagar();
    expect(r.grupos.map((g) => [g.beneficiario, g.vendas.length, g.totalCentavos])).toEqual([
      ["Carlos Corretor", 5, 1500000],
      ["Joana Gerente", 5, 500000],
    ]);
  });

  it("empreendimentos diferentes não se misturam", async () => {
    m.listarOS.mockResolvedValue([ordem(1), ordem(2, "Seleto Inhaúma")]);
    m.prepararEnvioOS.mockImplementation(async (_d: unknown, o: { numero: string }) => {
      const n = Number(o.numero.slice(-1));
      return { titulos: [titulo(n, 101, "Carlos Corretor", 300000, n)], bloqueios: [] };
    });
    expect((await listarAPagar()).grupos.map((g) => g.empreendimento)).toEqual(["Liv Primavera", "Seleto Inhaúma"]);
  });

  it("só entra venda aprovada nas três alçadas", async () => {
    aprovadas(1, 3);
    const r = await listarAPagar();
    expect(r.grupos[0].vendas.map((v) => v.numeroOS)).toEqual(["OS-2026-00001", "OS-2026-00003"]);
  });

  it("gera uma NF só, marca as cinco vendas e anexa as cinco OS", async () => {
    const { grupos, vencimento } = await listarAPagar();
    const r = await gerarTituloDoLote(grupos[0], vencimento);
    expect(r.ok).toBe(true);
    expect(m.enviarTituloSienge).toHaveBeenCalledTimes(1);
    const enviado = m.enviarTituloSienge.mock.calls[0][0].payload;
    expect(enviado).toMatchObject({ documentNumber: "LT2026-00001-101", totalInvoiceAmount: 15000, dueDate: vencimento });
    expect(enviado.documentNumber.length).toBeLessThanOrEqual(20);
    expect(enviado.notes).toContain("OS-2026-00005");
    for (const n of [1, 2, 3, 4, 5]) expect(JSON.parse(m.config.get(`sienge_titulo_OS2026-0000${n}-101`)!)).toMatchObject({ lote: "LT2026-00001-101", id: 9001 });
    expect(m.anexarOSNoTitulo).toHaveBeenCalledTimes(5);
    expect((await listarAPagar()).grupos.map((g) => g.beneficiario)).toEqual(["Joana Gerente"]);
  });

  it("não paga a mesma venda duas vezes, mesmo com a tela desatualizada", async () => {
    const { grupos, vencimento } = await listarAPagar();
    await gerarTituloDoLote(grupos[0], vencimento);
    const r = await gerarTituloDoLote(grupos[0], vencimento);
    expect(r.ok).toBe(false);
    expect(m.enviarTituloSienge).toHaveBeenCalledTimes(1);
  });

  it("se o Sienge recusar, as vendas continuam a pagar", async () => {
    m.enviarTituloSienge.mockResolvedValue({ documento: "LT2026-00001-101", ok: false, mensagem: "O Sienge recusou." });
    const { grupos, vencimento } = await listarAPagar();
    expect((await gerarTituloDoLote(grupos[0], vencimento)).ok).toBe(false);
    expect((await listarAPagar()).grupos[0].vendas).toHaveLength(5);
  });
});
