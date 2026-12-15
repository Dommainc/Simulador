import { beforeEach, describe, expect, it, vi } from "vitest";
import { pessoaExemplo } from "@/lib/comissoes/os/exemplo";
import type { DadosOS } from "@/lib/comissoes/os/tipos";

const m = vi.hoisted(() => ({ enviados: [] as string[] }));

vi.mock("@/lib/comissoes/banco", () => ({
  banco: {
    from: () => ({
      select: () => ({
        eq: (_c: string, v: string) => ({ maybeSingle: () => Promise.resolve({ data: m.enviados.map((d) => `sienge_titulo_${d}`).includes(v) ? { chave: v } : null, error: null }) }),
      }),
    }),
  },
}));
vi.mock("@/lib/comissoes/beneficiarios/repositorio", () => ({
  listarBeneficiarios: async () => [{ id: "1", tipo: "corretor", id_cv: "1", nome: "Principal Exemplo", documento: "111.111.111-11", ativo: true, codigo_sienge: 101 }],
}));
vi.mock("@/lib/comissoes/cienge/repositorio", async (importar) => ({
  ...(await importar<typeof import("@/lib/comissoes/cienge/repositorio")>()),
  lerPadroes: async () => ({ empresaMAD: "10", documentoNF: "NF", documentoPRC: "PRC", indexadorReal: "1", planoComissao: "2010101" }),
  listarEmpreendimentosSienge: async () => [{ empreendimento_chave: "liv primavera", empresa_spe: 20, building_id: 5, department_id: 6, resource_item: 7, centro_custo_id: 8 }],
}));
vi.mock("@/lib/comissoes/config/repositorio", () => ({
  lerParametros: async () => ({}),
  listarCentrosCustoSienge: async () => [{ codigo: 99, nome: "Mad Imobiliaria - Liv Primavera", empresa_codigo: 10 }],
}));

import { prepararEnvioOS } from "../envioOS";

const dados = {
  tipo: "comissao",
  venda: {
    canal: "house",
    empreendimentoChave: "liv-primavera",
    dataVenda: "2026-10-01",
    empreendimento: { valor: "Liv Primavera", origem: "cv" },
    bloco: { valor: "01", origem: "cv" },
    unidade: { valor: "305", origem: "cv" },
    valorVendaCentavos: { valor: 35200000, origem: "cv" },
  },
  principal: { papel: "corretor", rotulo: "Corretor", valorCentavos: 1000000, valorRegraCentavos: 1000000 },
  principalPessoa: pessoaExemplo("Principal Exemplo", "111.111.111-11"),
  beneficiarios: [],
} as unknown as DadosOS;

const opcoes = { numero: "OS-2026-00003", reservaCv: "1242", diaPagamento: 10, hoje: "2026-11-20" };

beforeEach(() => {
  m.enviados = [];
});

describe("preparar o envio de uma OS ao Sienge", () => {
  it("PRC: monta títulos com o documento PRC e o número PRC…", async () => {
    const r = await prepararEnvioOS(dados, { ...opcoes, tipo: "prc" });
    expect(r.bloqueios).toEqual([]);
    expect(r.titulos.map((t) => (t.payload as { documentNumber: string }).documentNumber)).toEqual(["PRC2026-00003-101"]);
    expect((r.titulos[0].payload as { documentIdentificationId: string }).documentIdentificationId).toBe("PRC");
  });

  it("NF: monta títulos com o documento NF e o número OS…", async () => {
    const r = await prepararEnvioOS(dados, { ...opcoes, tipo: "nf" });
    expect(r.titulos.map((t) => (t.payload as { documentNumber: string }).documentNumber)).toEqual(["OS2026-00003-101"]);
    expect((r.titulos[0].payload as { documentIdentificationId: string }).documentIdentificationId).toBe("NF");
  });

  it("PRC já enviada não bloqueia a NF, e não volta a ser enviada", async () => {
    m.enviados = ["PRC2026-00003-101"];
    const prc = await prepararEnvioOS(dados, { ...opcoes, tipo: "prc" });
    expect(prc.titulos).toEqual([]);
    expect(prc.jaEnviados).toEqual(["PRC2026-00003-101"]);
    const nf = await prepararEnvioOS(dados, { ...opcoes, tipo: "nf" });
    expect(nf.titulos).toHaveLength(1);
    expect(nf.jaEnviados).toEqual([]);
  });
});
