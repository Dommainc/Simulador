import { describe, expect, it } from "vitest";
import { calculateCommissions, type CalculationResult } from "../commission-calculator";
import { CASOS, REGRAS } from "./casos-regressao";
import gabarito from "./gabarito-calculadora.json";

// Gabarito gerado a partir da calculadora original (antes do motor novo).
// Tolerância de R$ 0,01: o código antigo usa ponto flutuante, o novo usa centavos.
const G = gabarito as Record<string, CalculationResult>;

function esperarProximo(real: Record<string, number | undefined>, esperado: Record<string, number | undefined>) {
  expect(Object.keys(real).sort()).toEqual(Object.keys(esperado).sort());
  for (const chave of Object.keys(esperado)) {
    expect(Math.abs((real[chave] ?? 0) - (esperado[chave] ?? 0)), chave).toBeLessThanOrEqual(0.01);
  }
}

describe("regressão da calculadora", () => {
  for (const regra of REGRAS) {
    for (const caso of CASOS) {
      const chave = `${regra} | ${caso.nome}`;
      it(chave, () => {
        const r = calculateCommissions(caso.valorAto, caso.valorContrato, regra);
        const e = G[chave];
        expect(Math.abs(r.dommaValue - e.dommaValue)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(r.commissionsToDistribute - e.commissionsToDistribute)).toBeLessThanOrEqual(0.01);
        esperarProximo(r.anticipations, e.anticipations);
        esperarProximo(r.finalCommissions, e.finalCommissions);
        esperarProximo(r.totalPayments, e.totalPayments);
      });
    }
  }
});
