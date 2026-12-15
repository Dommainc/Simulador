import { describe, expect, it } from 'vitest';
import type { ProSolutoFlowRow } from '@/lib/proSolutoCalculations';
import { aplicarEntradas, saldoDoProSoluto, somaEntradas } from '@/lib/fluxoEntradaAprovacao';

const linha = (month: number, proSolutoPayment: number, constructionFee = 0): ProSolutoFlowRow => ({
  month,
  date: `2027-${String(month).padStart(2, '0')}-15`,
  evolutionPercentage: 0,
  proSolutoPayment,
  constructionFee,
  total: proSolutoPayment + constructionFee,
  incomeCommitmentPercentage: 0,
  isConstructionFeeOverLimit: false,
});

const fluxo = [linha(1, 1000, 100), linha(2, 1000, 150), linha(3, 500, 200)];

describe('fluxo de entradas na aprovação', () => {
  it('soma os valores salvos quando nada foi digitado', () => {
    expect(somaEntradas(fluxo, {})).toBe(2500);
    expect(saldoDoProSoluto(2500, fluxo, {})).toBe(0);
  });

  it('o saldo desconta as entradas digitadas do pró-soluto total', () => {
    expect(saldoDoProSoluto(3000, fluxo, { 1: 1200 })).toBe(300);
    expect(saldoDoProSoluto(3000, fluxo, { 1: 1200, 2: 1300 })).toBe(0);
    expect(saldoDoProSoluto(3000, fluxo, { 1: 1200, 2: 1400 })).toBe(-100);
  });

  it('aplica só os meses digitados e mantém o total da linha coerente', () => {
    const novo = aplicarEntradas(fluxo, { 2: 1300 });
    expect(novo[1].proSolutoPayment).toBe(1300);
    expect(novo[1].constructionFee).toBe(150);
    expect(novo[1].total).toBe(1450);
    expect(novo[0]).toBe(fluxo[0]);
    expect(novo[2]).toBe(fluxo[2]);
  });

  it('valor digitado igual ao salvo não cria linha nova', () => {
    const novo = aplicarEntradas(fluxo, { 1: 1000 });
    expect(novo[0]).toBe(fluxo[0]);
  });

  it('o fluxo salvo com entradas distribuídas fecha no pró-soluto total', () => {
    const entradas = { 1: 1200, 2: 800, 3: 500 };
    const salvo = aplicarEntradas(fluxo, entradas);
    expect(somaEntradas(salvo, {})).toBe(2500);
    expect(saldoDoProSoluto(2500, salvo, {})).toBe(0);
  });
});
