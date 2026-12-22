import { describe, expect, it } from 'vitest';
import { corDaEtapaCv } from '@/lib/etapaCvCor';

describe('cor da etapa do CV (mesmo formato dos chips de status)', () => {
  it('venda fechada fica verde, como Aprovada', () => {
    expect(corDaEtapaCv('Nova Avaliação', true).texto).toBe('#0f6b43');
  });

  it('reprovação, cancelamento ou desistência ficam vermelhas, como Rejeitada', () => {
    expect(corDaEtapaCv('Reprovada pelo banco', false).texto).toBe('#b42318');
    expect(corDaEtapaCv('Cancelado', false).texto).toBe('#b42318');
    expect(corDaEtapaCv('Cliente desistiu', false).texto).toBe('#b42318');
  });

  it('o resto (em andamento) fica âmbar, como Em aprovação', () => {
    expect(corDaEtapaCv('Nova Avaliação', false).texto).toBe('#92400e');
  });
});
