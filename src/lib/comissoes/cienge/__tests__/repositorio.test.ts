import { describe, expect, it } from "vitest";
import type { Beneficiario } from "@/lib/comissoes/beneficiarios/repositorio";
import { montarCodigos, type EmpreendimentoSienge } from "../repositorio";

const benef = (extra: Partial<Beneficiario>): Beneficiario =>
  ({ id: "1", tipo: "corretor", id_cv: "1", nome: "Fulano", documento: "111.111.111-11", ativo: true, ...extra }) as Beneficiario;

const emp: EmpreendimentoSienge = { empreendimento_chave: "liv primavera", empresa_spe: 20, building_id: 5, department_id: 6, resource_item: 7, centro_custo_id: 8 };

describe("montarCodigos", () => {
  it("converte padrões e empreendimento no formato do envio", () => {
    const c = montarCodigos({ empresaMAD: "10", documentoNF: " NF ", documentoPRC: " PRC ", indexadorReal: "1", planoComissao: "2010101" }, emp, []);
    expect(c).toMatchObject({
      empresaMAD: 10,
      empresaSPE: 20,
      documentoNF: "NF",
      documentoPRC: "PRC",
      indexadorReal: 1,
      planoComissao: "2010101",
      empreendimento: { buildingId: 5, departmentId: 6, resourceItem: 7, centroCustoId: 8 },
    });
  });

  it("o que não foi cadastrado vira null, não zero", () => {
    const c = montarCodigos({ empresaMAD: "", indexadorReal: "abc" }, null, []);
    expect(c.empresaMAD).toBeNull();
    expect(c.indexadorReal).toBeNull();
    expect(c.empresaSPE).toBeNull();
    expect(c.documentoNF).toBeNull();
    expect(c.documentoPRC).toBeNull();
    expect(c.empreendimento).toBeNull();
  });

  it("indexa os credores pelo documento só com dígitos, ignorando inativos e sem código", () => {
    const c = montarCodigos({}, null, [
      benef({ codigo_sienge: 101 }),
      benef({ id: "2", documento: "222.222.222-22", codigo_sienge: 102, ativo: false }),
      benef({ id: "3", documento: "333.333.333-33", codigo_sienge: null }),
      benef({ id: "4", documento: null, codigo_sienge: 104 }),
    ]);
    expect(c.credores).toEqual({ "11111111111": 101 });
  });
});

describe("indexador Real aceita código 0", () => {
  it("o indexador 0 é válido (o Sienge tem indexador com código 0); empresa MAD 0 não é", () => {
    const c = montarCodigos({ empresaMAD: "0", indexadorReal: "0" }, null, []);
    expect(c.indexadorReal).toBe(0);
    expect(c.empresaMAD).toBeNull();
    expect(montarCodigos({ indexadorReal: "" }, null, []).indexadorReal).toBeNull();
  });
});
