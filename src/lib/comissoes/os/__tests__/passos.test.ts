import { describe, expect, it } from "vitest";
import { REGRA_EXEMPLO } from "../exemplo";
import { motivoBloqueio, podeContinuar, TEXTO_BLOQUEIO } from "../passos";

const ok = { regra: REGRA_EXEMPLO, contratoCentavos: 35200000, atoCentavos: 200000 };

describe("quando dá para seguir do passo 1 para a OS", () => {
  it("com regra, contrato e ato válidos pode seguir", () => {
    expect(motivoBloqueio(ok)).toBeNull();
    expect(podeContinuar(ok)).toBe(true);
  });

  it("o ato pode ser zero (a OS não exige ato), mas não maior que o contrato", () => {
    expect(podeContinuar({ ...ok, atoCentavos: 0 })).toBe(true);
    expect(motivoBloqueio({ ...ok, atoCentavos: 35200001 })).toBe("ato");
    expect(podeContinuar({ ...ok, atoCentavos: 35200000 })).toBe(true);
  });

  it("sem regra ou sem contrato não segue, e diz o motivo", () => {
    expect(motivoBloqueio({ ...ok, regra: undefined })).toBe("regra");
    expect(motivoBloqueio({ ...ok, contratoCentavos: 0 })).toBe("contrato");
    // a regra é a primeira coisa pedida
    expect(motivoBloqueio({ regra: undefined, contratoCentavos: 0, atoCentavos: 0 })).toBe("regra");
    expect(TEXTO_BLOQUEIO.regra).toMatch(/regra/i);
    expect(TEXTO_BLOQUEIO.contrato).toMatch(/contrato/i);
    expect(TEXTO_BLOQUEIO.ato).toMatch(/ato/i);
  });
});
