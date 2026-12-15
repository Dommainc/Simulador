import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { linkReservaCv } from '@/lib/reservaCvApi';

describe('ids da unidade no CV acompanham o empreendimento escolhido', () => {
  it('trocar de empreendimento no seletor limpa os ids do CV da unidade anterior', () => {
    const fonte = readFileSync('src/components/wizard/steps/PropertyStep.tsx', 'utf-8');
    expect(fonte).toContain('const trocou = selected.id !== property.empreendimento_id;');
    expect(fonte).toContain('...(trocou ? { cv_idempreendimento: undefined, cv_idunidade: undefined } : {})');
  });
  it('o pré-cadastro que traz outro empreendimento também limpa esses ids', () => {
    const fonte = readFileSync('src/components/wizard/steps/ClientsStep.tsx', 'utf-8');
    expect(fonte).toContain('const trocouEmpreendimento = empData.id !== state.proposal.property.empreendimento_id;');
  });
});

describe('link da reserva no CV', () => {
  it('abre a reserva na aba de informações da administração', () => {
    expect(linkReservaCv('https://domma.cvcrm.com.br/', '1284')).toBe('https://domma.cvcrm.com.br/gestor/comercial/reservas/1284/administrar#index_informacoes');
    expect(linkReservaCv('https://domma.cvcrm.com.br', '1284')).toBe('https://domma.cvcrm.com.br/gestor/comercial/reservas/1284/administrar#index_informacoes');
  });
});
