import { describe, expect, it } from "vitest";
import {
  baseDoSienge,
  cabecalhoBasic,
  LIMITE_POR_PAGINA,
  limparSegredo,
  normalizarPagina,
  recursoValido,
  ROTAS,
  subdominioValido,
  temMaisPaginas,
  urlDaPagina,
} from "../../../../../supabase/functions/_shared/comissoes/siengeRecursos";

describe("rotas permitidas do Sienge", () => {
  it("só aceita os cinco recursos de leitura combinados", () => {
    expect(Object.keys(ROTAS).sort()).toEqual(["centrosCusto", "documentos", "empresas", "indexadores", "planos"]);
    expect(recursoValido("empresas")).toBe(true);
    expect(recursoValido("bills")).toBe(false);
    expect(recursoValido("toString")).toBe(false);
    expect(recursoValido(undefined)).toBe(false);
  });

  it("monta a URL da página com limite, deslocamento e só documentos ativos", () => {
    const base = baseDoSienge("domma");
    expect(base).toBe("https://api.sienge.com.br/domma/public/api/v1");
    expect(urlDaPagina(base, "empresas", 1)).toBe(`${base}/companies?limit=${LIMITE_POR_PAGINA}&offset=0`);
    expect(urlDaPagina(base, "centrosCusto", 3)).toBe(`${base}/cost-centers?limit=${LIMITE_POR_PAGINA}&offset=${2 * LIMITE_POR_PAGINA}`);
    expect(urlDaPagina(base, "documentos", 1)).toContain("&active=true");
    expect(urlDaPagina(base, "indexadores", 0)).toContain("offset=0");
  });

  it("valida o subdomínio e monta o cabeçalho Basic", () => {
    expect(subdominioValido("domma")).toBe(true);
    expect(subdominioValido("domma/../x")).toBe(false);
    expect(subdominioValido("https://domma")).toBe(false);
    expect(cabecalhoBasic("usuario", "senha")).toBe("Basic " + btoa("usuario:senha"));
  });

  it("limpa segredos colados com espaço, quebra de linha ou aspas", () => {
    expect(limparSegredo(' "abc123"\n')).toEqual({ valor: "abc123", valido: true });
    expect(limparSegredo("com espaco").valido).toBe(false);
    expect(limparSegredo("").valido).toBe(false);
    expect(limparSegredo(undefined).valido).toBe(false);
  });
});

describe("leitura das respostas do Sienge", () => {
  it("empresas: usa o nome fantasia como nome e guarda a razão social e o CNPJ", () => {
    const r = normalizarPagina({
      resultSetMetadata: { count: 2, offset: 0, limit: 200 },
      results: [
        { id: 10, name: "MAD IMOBILIARIA LTDA", tradeName: "MAD", cnpj: "11.222.333/0001-81" },
        { id: 20, name: "SPE LIV PRIMAVERA SPE LTDA", cnpj: "22.333.444/0001-55" },
      ],
    });
    expect(r.total).toBe(2);
    expect(r.linhas).toEqual([
      { codigo: "10", nome: "MAD", razao: "MAD IMOBILIARIA LTDA", cnpj: "11.222.333/0001-81" },
      { codigo: "20", nome: "SPE LIV PRIMAVERA SPE LTDA", cnpj: "22.333.444/0001-55" },
    ]);
  });

  it("centros de custo: traz o código da empresa dona", () => {
    const r = normalizarPagina({ results: [{ id: 8, name: "Liv Primavera", idCompany: 20, cnpj: "22.333.444/0001-55" }] });
    expect(r.linhas).toEqual([{ codigo: "8", nome: "Liv Primavera", cnpj: "22.333.444/0001-55", empresa: "20" }]);
    expect(r.total).toBeNull();
  });

  it("aceita a lista em outras chaves, na raiz, e códigos em texto (documentos, planos)", () => {
    expect(normalizarPagina({ costCenters: [{ id: 1, name: "A", idCompany: 3 }] }).linhas[0]).toMatchObject({ codigo: "1", empresa: "3" });
    expect(normalizarPagina([{ id: "NF", name: "Nota fiscal" }]).linhas).toEqual([{ codigo: "NF", nome: "Nota fiscal" }]);
    expect(normalizarPagina({ results: [{ id: "2.01.01", description: "Comissão de venda" }] }).linhas).toEqual([{ codigo: "2.01.01", nome: "Comissão de venda" }]);
  });

  it("ignora linhas sem código e respostas que não são lista", () => {
    expect(normalizarPagina({ results: [{ name: "sem id" }, null, { id: 5, name: "ok" }] }).linhas).toEqual([{ codigo: "5", nome: "ok" }]);
    expect(normalizarPagina("erro").linhas).toEqual([]);
    expect(normalizarPagina(null).linhas).toEqual([]);
  });

  it("decide se há mais páginas pelo total ou pela página cheia", () => {
    expect(temMaisPaginas(1, 200, 450)).toBe(true);
    expect(temMaisPaginas(3, 50, 450)).toBe(false);
    expect(temMaisPaginas(1, 200, null)).toBe(true);
    expect(temMaisPaginas(1, 37, null)).toBe(false);
  });
});

import { validarTitulo } from "../../../../../supabase/functions/_shared/comissoes/siengeRecursos";

describe("validação do título antes de enviar", () => {
  const completo = {
    debtorId: 15,
    creditorId: 2760,
    documentIdentificationId: 1,
    documentNumber: "OS2026-00001-2760",
    issueDate: "2026-11-25",
    dueDate: "2026-12-10",
    billDate: "2026-11-11",
    baseDate: "2026-11-11",
    installmentsNumber: 1,
    indexId: 0,
    totalInvoiceAmount: 5400.03,
    discount: 0,
  };
  it("aceita um título completo, inclusive indexador 0", () => {
    expect(validarTitulo(completo)).toBeNull();
  });
  it("recusa o que falta ou está errado", () => {
    expect(validarTitulo(null)).toMatch(/ausente/);
    expect(validarTitulo({ ...completo, creditorId: undefined })).toMatch(/creditorId/);
    expect(validarTitulo({ ...completo, documentIdentificationId: "NF" })).toBeNull();
    expect(validarTitulo({ ...completo, documentIdentificationId: "" })).toMatch(/código do documento/);
    expect(validarTitulo({ ...completo, documentNumber: "  " })).toMatch(/documento/);
    expect(validarTitulo({ ...completo, documentNumber: "OS-2026-00003-corretor-16584008797" })).toMatch(/20 caracteres/);
    expect(validarTitulo({ ...completo, totalInvoiceAmount: 0 })).toMatch(/maior que zero/);
    expect(validarTitulo({ ...completo, dueDate: "10/12/2026" })).toMatch(/dueDate/);
    expect(validarTitulo({ ...completo, installmentsNumber: 0 })).toMatch(/parcelas/);
  });
});
