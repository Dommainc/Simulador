import { describe, expect, it } from "vitest";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import { deRascunho, lerNumeroBR, paraRascunho, rascunhoVazio, type Rascunho } from "../rascunho";

describe("lerNumeroBR", () => {
  it("lê números no formato brasileiro", () => {
    expect(lerNumeroBR("4,2")).toBe(4.2);
    expect(lerNumeroBR("2.000,00")).toBe(2000);
    expect(lerNumeroBR("R$ 1.234,56")).toBe(1234.56);
    expect(lerNumeroBR("0,075")).toBe(0.075);
    expect(lerNumeroBR("")).toBeNull();
    expect(lerNumeroBR("abc")).toBeNaN();
  });
});

describe("paraRascunho → deRascunho", () => {
  it("ida e volta preserva a regra", () => {
    for (const regra of Object.values(REGRAS_SEED)) {
      const r = deRascunho(paraRascunho(regra));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.regra).toEqual({ enviarSienge: false, diaPagamento: null, ...regra });
    }
  });

  it("mostra o mínimo Domma em reais", () => {
    expect(paraRascunho(REGRAS_SEED.imob_ate_5).dommaMinimo).toBe("2.000,00");
    expect(paraRascunho(REGRAS_SEED.imob_ate_5).papeis[1].taxa).toBe("0,5");
  });
});

describe("validação", () => {
  const valida = (): Rascunho => ({ ...paraRascunho(REGRAS_SEED.imob_ate_5), id: undefined, nome: "Nova" });

  it("aceita uma regra nova válida", () => {
    expect(deRascunho(valida()).ok).toBe(true);
  });

  it("aponta nome vazio, vigência invertida e papel repetido", () => {
    const r = valida();
    r.nome = " ";
    r.fim = "2025-01-01";
    r.papeis[1].papel = "imobiliaria";
    const res = deRascunho(r);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.erros).toContain("Dê um nome à regra.");
      expect(res.erros).toContain("O fim da vigência é anterior ao início.");
      expect(res.erros).not.toContain("Imobiliária aparece mais de uma vez.");
    }
  });

  it("exige taxa ou valor fixo conforme a base", () => {
    const r = valida();
    r.papeis[0].taxa = "";
    r.papeis[1].base = "fixo";
    const res = deRascunho(r);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.erros).toContain("Imobiliária: informe uma taxa entre 0 e 100%.");
      expect(res.erros).toContain("Viabilizador: informe o valor fixo.");
    }
  });

  it("antecipação exige mínimo Domma e soma até 100%", () => {
    const r = valida();
    r.dommaMinimo = "";
    expect(deRascunho(r)).toMatchObject({ ok: false });
    const r2 = valida();
    r2.papeis[1].antecipacao = "20";
    const res = deRascunho(r2);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.erros[0]).toMatch(/somam 110%/);
  });

  it("rascunho de prêmio começa sem mínimo Domma e com valor fixo", () => {
    const r = rascunhoVazio("premio");
    expect(r.dommaMinimo).toBe("");
    expect(r.papeis[0].base).toBe("fixo");
  });

  it("aceita o mesmo papel mais de uma vez (ex.: dois coordenadores com taxas diferentes)", () => {
    const r = paraRascunho(REGRAS_SEED.imob_ate_5);
    r.papeis.push({ ...r.papeis[0], chave: "dup", papel: r.papeis[0].papel, taxa: "0,25", antecipacao: "0" });
    const res = deRascunho(r);
    expect(res.erros).toEqual([]);
    expect(res.regra?.papeis.filter((p) => p.papel === r.papeis[0].papel)).toHaveLength(2);
  });
});
