import { describe, it, expect } from 'vitest';
import { ehHouse, canalDaImobiliaria } from '@/lib/canalImobiliaria';

describe('canal pela imobiliária do corretor no CV', () => {
  it('MAD é HOUSE, com ou sem complemento, acento ou caixa', () => {
    expect(ehHouse('MAD')).toBe(true);
    expect(ehHouse(' mad ')).toBe(true);
    expect(ehHouse('MAD Imóveis')).toBe(true);
    expect(canalDaImobiliaria('Mad Imoveis')).toBe('house');
  });

  it('outras imobiliárias são IMOB, mesmo começando com as mesmas letras', () => {
    expect(ehHouse('MADEIRA Imóveis')).toBe(false);
    expect(canalDaImobiliaria('Lopes')).toBe('imob');
  });

  it('sem imobiliária no CV não define o canal', () => {
    expect(canalDaImobiliaria('')).toBeNull();
    expect(canalDaImobiliaria(null)).toBeNull();
  });
});
