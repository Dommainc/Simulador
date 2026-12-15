import { describe, it, expect, beforeEach } from 'vitest';
import { CHAVE_VALORES_OCULTOS, lerValoresOcultos, salvarValoresOcultos } from '@/lib/valoresOcultos';

describe('preferência Ocultar valores', () => {
  beforeEach(() => localStorage.clear());

  it('começa mostrando os valores quando nunca foi escolhido', () => {
    expect(lerValoresOcultos()).toBe(false);
  });

  it('lembra que os valores estão ocultos depois de salvar', () => {
    salvarValoresOcultos(true);
    expect(localStorage.getItem(CHAVE_VALORES_OCULTOS)).toBe('1');
    expect(lerValoresOcultos()).toBe(true);
  });

  it('volta a mostrar os valores quando a escolha é desfeita', () => {
    salvarValoresOcultos(true);
    salvarValoresOcultos(false);
    expect(lerValoresOcultos()).toBe(false);
  });

  it('valor corrompido ou desconhecido conta como mostrar os valores', () => {
    localStorage.setItem(CHAVE_VALORES_OCULTOS, 'sim');
    expect(lerValoresOcultos()).toBe(false);
  });
});
