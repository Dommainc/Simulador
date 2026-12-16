import { describe, it, expect } from 'vitest';
import { gerenteParaPdf } from '@/lib/pdfGenerator';

describe('gerenteParaPdf', () => {
  it('tira o prefixo e a Ana Karla quando há mais de um gerente', () => {
    expect(gerenteParaPdf('Gerente Ana Karla, Natalia Hafi')).toBe('Natalia Hafi');
  });

  it('mantém um gerente só, mesmo que seja Ana Karla', () => {
    expect(gerenteParaPdf('Ana Karla')).toBe('Ana Karla');
    expect(gerenteParaPdf('Natalia Hafi')).toBe('Natalia Hafi');
  });

  it('não altera os outros nomes de uma lista', () => {
    expect(gerenteParaPdf('Ana Karla, Natalia Hafi, Rafael David')).toBe('Natalia Hafi, Rafael David');
  });

  it('devolve vazio quando não há gerente', () => {
    expect(gerenteParaPdf(undefined)).toBe('');
    expect(gerenteParaPdf('  ')).toBe('');
  });
});
