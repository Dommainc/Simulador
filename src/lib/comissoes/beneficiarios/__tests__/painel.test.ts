import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/comissoes/banco", () => ({ banco: {} }));

import { faltamTrazer, indexarPessoasDoPainel, pessoaDoBeneficiario, statusPagamento, type PessoaDoPainel } from "../painel";

const pessoas: PessoaDoPainel[] = [
  { tipo: "corretor", id_cv: "301", nome: "Corretor A", rotulo: "Corretor com acesso" },
  { tipo: "corretor", id_cv: "295", nome: "Corretor B", rotulo: "Corretor com acesso" },
  { tipo: "usuario", id_cv: "153", nome: "Gerente Sul", rotulo: "Gerente · Time Sul" },
];

describe("beneficiários × pessoas do painel", () => {
  it("marca o beneficiário que já está no painel pelo tipo e pelo id do CV", () => {
    const indice = indexarPessoasDoPainel(pessoas);
    expect(pessoaDoBeneficiario(indice, { tipo: "corretor", id_cv: "301" })?.nome).toBe("Corretor A");
    expect(pessoaDoBeneficiario(indice, { tipo: "usuario", id_cv: "153" })?.rotulo).toBe("Gerente · Time Sul");
    // Mesmo id em outro tipo não é a mesma pessoa (id de corretor e de usuário do CV são numerações diferentes).
    expect(pessoaDoBeneficiario(indice, { tipo: "usuario", id_cv: "301" })).toBeNull();
    expect(pessoaDoBeneficiario(indice, { tipo: "fixo", id_cv: null })).toBeNull();
  });

  it("só traz do painel quem ainda não é beneficiário", () => {
    const faltam = faltamTrazer([{ tipo: "corretor", id_cv: "301" }, { tipo: "imobiliaria", id_cv: "9" }, { tipo: "fixo", id_cv: null }], pessoas);
    expect(faltam.map((p) => p.id_cv)).toEqual(["295", "153"]);
    expect(faltamTrazer([], [])).toEqual([]);
  });
});

describe("statusPagamento", () => {
  it("pronto com Pix e código do Sienge", () => {
    expect(statusPagamento({ pix: "a@b.com", banco: null, conta: null, codigo_sienge: 12 })).toEqual({ pronto: true, faltando: [] });
  });
  it("aceita conta bancária no lugar do Pix", () => {
    expect(statusPagamento({ pix: null, banco: "341", conta: "123", codigo_sienge: 12 }).pronto).toBe(true);
  });
  it("lista o que falta e trata quem não é beneficiário", () => {
    expect(statusPagamento({ pix: null, banco: null, conta: null, codigo_sienge: null }).faltando).toEqual(["Pix ou conta", "código do Sienge"]);
    expect(statusPagamento(undefined)).toEqual({ pronto: false, faltando: ["não é beneficiário"] });
  });
});
