import { beforeEach, describe, expect, it, vi } from "vitest";

// Banco de mentira: cada tabela tem linhas "salvas"; upsert e insert só registram o que foi enviado.
const banco = vi.hoisted(() => ({
  dados: {} as Record<string, Record<string, unknown>[]>,
  upserts: [] as { tabela: string; linhas: unknown }[],
  inserts: [] as { tabela: string; linhas: unknown }[],
  erro: null as Error | null,
}));

vi.mock("@/lib/comissoes/banco", () => ({
  banco: {
    from: (tabela: string) => {
      const linhas = () => banco.dados[tabela] ?? [];
      const resposta = () => Promise.resolve({ data: linhas(), error: banco.erro });
      const consulta = {
        select: () => Object.assign(resposta(), consulta),
        in: () => resposta(),
        eq: (_c: string, v: string) => ({ maybeSingle: () => Promise.resolve({ data: linhas().find((l) => l.chave === v) ?? null, error: null }) }),
        upsert: (l: unknown) => {
          banco.upserts.push({ tabela, linhas: l });
          return Promise.resolve({ error: banco.erro });
        },
        insert: (l: unknown) => {
          banco.inserts.push({ tabela, linhas: l });
          return Promise.resolve({ error: banco.erro });
        },
      };
      return consulta;
    },
  },
}));
vi.mock("@/lib/comissoes/cv/cliente", () => ({ buscarNoCV: vi.fn() }));

import { acrescentarNovas } from "../cliente";
import { ehPlanoDeComissao, lerCatalogos, sincronizarCatalogos, sincronizarCentrosCusto, sincronizarEmpresas, sincronizarEmpreendimentosCV, ultimaSincronizacao } from "../sincronizar";

const linhasEnviadas = (tabela: string) => banco.upserts.filter((u) => u.tabela === tabela).flatMap((u) => (Array.isArray(u.linhas) ? u.linhas : [u.linhas]));

beforeEach(() => {
  banco.dados = {};
  banco.upserts = [];
  banco.inserts = [];
  banco.erro = null;
});

describe("sincronizar empresas com o Sienge", () => {
  it("empresas novas entram como SPE; as que já existem mantêm o tipo (MAD) e só atualizam nome e CNPJ", async () => {
    banco.dados.sienge_empresas = [{ codigo: 10, tipo: "mad" }];
    const r = await sincronizarEmpresas(async () => [
      { codigo: "10", nome: "MAD", razao: "MAD IMOBILIARIA LTDA", cnpj: "11.222.333/0001-81" },
      { codigo: "20", nome: "SPE Liv", cnpj: "22.333.444/0001-55" },
      { codigo: "abc", nome: "inválida" },
    ]);
    expect(linhasEnviadas("sienge_empresas")).toEqual([
      { codigo: 10, nome: "MAD", cnpj: "11.222.333/0001-81", tipo: "mad" },
      { codigo: 20, nome: "SPE Liv", cnpj: "22.333.444/0001-55", tipo: "spe" },
    ]);
    expect(r).toMatchObject({ total: 2, novos: 1, atualizados: 1 });
    expect(r.avisos.join(" ")).toMatch(/entraram como SPE/);
    // registra quando foi a sincronização
    expect(linhasEnviadas("configuracoes")).toEqual([expect.objectContaining({ chave: "sync_empresas" })]);
  });

  it("avisa quando o Sienge não devolve nada e não grava empresas", async () => {
    const r = await sincronizarEmpresas(async () => []);
    expect(r.total).toBe(0);
    expect(r.avisos[0]).toMatch(/nenhuma empresa/);
    expect(linhasEnviadas("sienge_empresas")).toEqual([]);
  });

  it("propaga o erro do banco", async () => {
    banco.erro = new Error("sem permissão");
    await expect(sincronizarEmpresas(async () => [])).rejects.toThrow("sem permissão");
  });
});

describe("sincronizar centros de custo com o Sienge", () => {
  it("liga cada centro à empresa que já está cadastrada e não apaga o vínculo dos que ficaram sem empresa", async () => {
    banco.dados.sienge_empresas = [{ codigo: 20 }];
    banco.dados.sienge_centros_custo = [{ codigo: 8 }];
    const r = await sincronizarCentrosCusto(async () => [
      { codigo: "8", nome: "Liv Primavera", empresa: "20" },
      { codigo: "9", nome: "Outro", empresa: "99" }, // empresa que ainda não foi sincronizada
      { codigo: "10", nome: "Sem empresa" },
    ]);
    const enviadas = linhasEnviadas("sienge_centros_custo");
    expect(enviadas).toContainEqual({ codigo: 8, nome: "Liv Primavera", empresa_codigo: 20 });
    // sem a empresa local, a coluna empresa_codigo nem é enviada: o vínculo existente é preservado
    expect(enviadas).toContainEqual({ codigo: 9, nome: "Outro" });
    expect(enviadas).toContainEqual({ codigo: 10, nome: "Sem empresa" });
    expect(r).toMatchObject({ total: 3, novos: 2, atualizados: 1 });
    expect(r.avisos.join(" ")).toMatch(/2 centros de custo estão sem empresa/);
  });
});

describe("listas do Sienge (documentos, indexadores, planos)", () => {
  it("guarda cada lista e lê de volta, ignorando valor corrompido", async () => {
    const r = await sincronizarCatalogos(async (recurso) => {
      if (recurso === "documentos") return [{ codigo: "NF", nome: "Nota fiscal" }];
      if (recurso === "indexadores") return [{ codigo: "1", nome: "Real" }];
      return [{ codigo: "2.01.01", nome: "Comissão de venda" }, { codigo: "2.01.02", nome: "Outro" }];
    });
    expect(r.total).toBe(3); // o plano "Outro" não é de comissão e não entra
    const salvas = linhasEnviadas("configuracoes");
    expect(salvas).toContainEqual({ chave: "sienge_catalogo_documentos", valor: JSON.stringify([{ codigo: "NF", nome: "Nota fiscal" }]) });
    expect(salvas.map((s) => (s as { chave: string }).chave)).toContain("sync_catalogos");

    banco.dados.configuracoes = [
      { chave: "sienge_catalogo_documentos", valor: JSON.stringify([{ codigo: "NF", nome: "Nota fiscal" }]) },
      { chave: "sienge_catalogo_indexadores", valor: "{quebrado" },
    ];
    expect(await lerCatalogos()).toEqual({ documentos: [{ codigo: "NF", nome: "Nota fiscal" }], indexadores: [], planos: [] });
  });
});

describe("última sincronização e empreendimentos do CV", () => {
  it("lê quando foi a última sincronização (ou null)", async () => {
    expect(await ultimaSincronizacao("empresas")).toBeNull();
    banco.dados.configuracoes = [{ chave: "sync_empresas", valor: "2026-11-25T17:00:00.000Z" }];
    expect(await ultimaSincronizacao("empresas")).toBe("2026-11-25T17:00:00.000Z");
  });

  it("empreendimentos do CV entram sem códigos, sem repetir e sem mexer nos que já existem", async () => {
    banco.dados.sienge_empreendimentos = [{ empreendimento_chave: "liv-primavera" }];
    const r = await sincronizarEmpreendimentosCV(async () => ({
      consulta: [
        { idempreendimento: 1, nome: "Liv Primavera" },
        { idempreendimento: 2, nome: "Seleto Inhaúma" },
        { idempreendimento: 3, nome: "Seleto  Inhaúma" },
      ],
    }));
    expect(banco.inserts).toEqual([{ tabela: "sienge_empreendimentos", linhas: [{ empreendimento_chave: "seleto-inhauma" }] }]);
    expect(r).toMatchObject({ total: 2, novos: 1, atualizados: 1 });
    expect(r.avisos.join(" ")).toMatch(/sem códigos/);
  });
});

describe("leitura paginada sem repetir códigos", () => {
  it("não acrescenta o que já foi lido (páginas que repetem a lista inteira)", () => {
    const todas: { codigo: string; nome: string }[] = [];
    const vistos = new Set<string>();
    const lista = [{ codigo: "2011007", nome: "Comissão de Venda" }, { codigo: "20110", nome: "COMISSÕES DE VENDAS" }];
    expect(acrescentarNovas(todas, vistos, lista)).toBe(2);
    expect(acrescentarNovas(todas, vistos, lista)).toBe(0);
    expect(todas).toHaveLength(2);
  });
});

describe("planos de comissão", () => {
  it("reconhece só os planos de comissão, com ou sem acento e em qualquer caixa", () => {
    expect(ehPlanoDeComissao({ codigo: "1", nome: "Comissão de Venda" })).toBe(true);
    expect(ehPlanoDeComissao({ codigo: "2", nome: "COMISSÕES DE VENDAS" })).toBe(true);
    expect(ehPlanoDeComissao({ codigo: "3", nome: "Receitas de Vendas de Imóveis" })).toBe(false);
  });
});
