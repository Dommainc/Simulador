import { describe, expect, it } from "vitest";
import { fixosDe } from "@/lib/comissoes/config/definicoes";
import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import { aplicarPapeisFixos } from "../papeisFixos";

const pct = (papeis: { papel: string; percentual: number }[], nome: string) => papeis.filter((p) => p.papel === nome).map((p) => p.percentual);

describe("papéis fixos por regra", () => {
  const fixos = fixosDe();

  it("regra House: Carolina 0,55% e Yuri 0,3% uma vez só, sem duplicar o que a regra já gravava", () => {
    const r = aplicarPapeisFixos(REGRAS_SEED.house_novo, fixos);
    expect(pct(r.papeis, "diretor")).toEqual([0.55]);
    expect(pct(r.papeis, "diretorVendas")).toEqual([0.3]);
    expect(pct(r.papeis, "coordenador")).toEqual([]);
    expect(pct(r.papeis, "corretor")).toEqual(pct(REGRAS_SEED.house_novo.papeis, "corretor"));
  });

  it("regra IMOB: Yuri 0,3% (mob incluído) e Lucas 0,15% como coordenador, sem diretor", () => {
    const r = aplicarPapeisFixos(REGRAS_SEED.imob_ate_5, fixos);
    expect(pct(r.papeis, "diretorVendas")).toEqual([0.3]);
    expect(pct(r.papeis, "coordenador")).toEqual([0.15]);
    expect(pct(r.papeis, "diretor")).toEqual([]);
  });

  it("o % configurado no painel vale na conta", () => {
    const r = aplicarPapeisFixos(REGRAS_SEED.house_novo, fixosDe({ fixo_diretor_house_pct: "0,6" }));
    expect(pct(r.papeis, "diretor")).toEqual([0.6]);
  });

  it("não altera a regra gravada", () => {
    const antes = JSON.stringify(REGRAS_SEED.house_novo);
    aplicarPapeisFixos(REGRAS_SEED.house_novo, fixos);
    expect(JSON.stringify(REGRAS_SEED.house_novo)).toBe(antes);
  });
});
