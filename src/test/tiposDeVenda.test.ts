import { describe, it, expect } from 'vitest';
import {
  tipoDaSimulacao,
  etapasDoTipo,
  passosDoTipo,
  atoMinimoDireta,
  validarEscolhaTipo,
  validarAtoDireta,
  rotuloDoTipo,
  TIPOS_DE_VENDA,
  PENDENCIAS,
} from '@/lib/tiposDeVenda';
import type { WizardStep } from '@/types/proposal';

const TODAS: WizardStep[] = ['clients', 'intermediaries', 'property', 'approval', 'simulation', 'calculations', 'summary'];

describe('tipoDaSimulacao', () => {
  it('simulação antiga, sem o campo, é Venda Normal', () => {
    expect(tipoDaSimulacao(undefined)).toBe('normal');
    expect(tipoDaSimulacao(null)).toBe('normal');
    expect(tipoDaSimulacao({})).toBe('normal');
    expect(tipoDaSimulacao({ tipo_venda: 'x' as never })).toBe('normal');
  });
  it('reconhece Futura e Direta', () => {
    expect(tipoDaSimulacao({ tipo_venda: 'futura' })).toBe('futura');
    expect(tipoDaSimulacao({ tipo_venda: 'direta' })).toBe('direta');
  });
});

describe('etapas por tipo', () => {
  it('a Venda Direta não tem Carta de Aprovação', () => {
    const e = etapasDoTipo('direta', TODAS);
    expect(e).toHaveLength(6);
    expect(e).not.toContain('approval');
  });
  it('Normal e Futura mantêm as sete etapas', () => {
    expect(etapasDoTipo('normal', TODAS)).toHaveLength(7);
    expect(etapasDoTipo('futura', TODAS)).toHaveLength(7);
  });
  it('passosDoTipo renumera de 1 a 6 na Venda Direta', () => {
    const p = passosDoTipo('direta');
    expect(p.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(p.map((s) => s.key)).not.toContain('approval');
    expect(p[p.length - 1].key).toBe('summary');
  });
  it('passosDoTipo mantém a numeração original nas outras', () => {
    expect(passosDoTipo('normal').map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('ato mínimo da Venda Direta', () => {
  it('é 40% do valor de venda quando não há desconto', () => {
    expect(atoMinimoDireta(250000)).toBe(100000);
  });
  it('incide sobre o valor final, depois do desconto', () => {
    expect(atoMinimoDireta(300000, 10000)).toBe(116000);
    expect(validarAtoDireta(115999.99, 300000, 10000)).toMatch(/40%/);
    expect(validarAtoDireta(116000, 300000, 10000)).toBeNull();
  });
  it('desconto maior que a venda não gera mínimo negativo', () => {
    expect(atoMinimoDireta(1000, 5000)).toBe(0);
  });
  it('arredonda para cima em centavos, nunca abaixo de 40%', () => {
    expect(atoMinimoDireta(333333.33)).toBe(133333.34);
  });
  it('sem valor de venda não há mínimo', () => {
    expect(atoMinimoDireta(0)).toBe(0);
    expect(atoMinimoDireta(-5)).toBe(0);
  });
  it('bloqueia ato abaixo do mínimo e aceita o mínimo ou mais', () => {
    expect(validarAtoDireta(99999.99, 250000)).toMatch(/40%/);
    expect(validarAtoDireta(100000, 250000)).toBeNull();
    expect(validarAtoDireta(150000, 250000)).toBeNull();
  });
});

describe('escolha do tipo', () => {
  it('Venda Futura exige ao menos uma pendência', () => {
    expect(validarEscolhaTipo('futura', [])).toMatch(/pendência/i);
    expect(validarEscolhaTipo('futura', ['serasa'])).toBeNull();
  });
  it('Normal e Direta não pedem pendências', () => {
    expect(validarEscolhaTipo('normal', [])).toBeNull();
    expect(validarEscolhaTipo('direta', [])).toBeNull();
  });
  it('os três tipos e as cinco pendências estão cadastrados', () => {
    expect(TIPOS_DE_VENDA.map((t) => t.valor)).toEqual(['normal', 'futura', 'direta']);
    expect(PENDENCIAS.map((p) => p.valor)).toEqual(['serasa', 'bacen', 'documentacao', 'ir_futuro', 'endividamento']);
    expect(rotuloDoTipo('direta')).toBe('Venda Direta');
  });
});
