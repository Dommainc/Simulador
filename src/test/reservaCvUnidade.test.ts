import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { idsCvDaUnidade } from '@/lib/reservaCvUnidade';
import type { MapaEmpreendimento } from '@/types/mapa';

const mapa: MapaEmpreendimento = {
  id_empreendimento: '7',
  nome: 'Prime Caxias',
  totais: { disponivel: 1, reservada: 0, vendida: 0, bloqueada: 0, em_processo: 0, desconhecido: 0, total: 2 } as any,
  blocos: [{
    fase: 'Fase 1',
    bloco: 'Bloco 1',
    unidades: [
      { id: 4399, unidade: 'BL 01 -708', bloco: 'Bloco 1', status: 'vendida' },
      { id: 4400, unidade: 'BL 01 -708', bloco: 'Bloco 1', status: 'disponivel' },
      { id: 4401, unidade: '101', bloco: 'Bloco 1', status: 'disponivel' },
    ],
  }],
};

describe('idsCvDaUnidade', () => {
  it('devolve o id da unidade e do empreendimento do mapa pelo bloco e número', () => {
    expect(idsCvDaUnidade(mapa, '7', 'Bloco 1', '101')).toEqual({ cv_idempreendimento: '7', cv_idunidade: '4401' });
  });

  it('prefere a unidade disponível quando o número se repete no bloco', () => {
    expect(idsCvDaUnidade(mapa, '7', 'Bloco 1', 'BL 01 -708')?.cv_idunidade).toBe('4400');
  });

  it('devolve null sem mapa, sem bloco, sem unidade ou sem id de empreendimento', () => {
    expect(idsCvDaUnidade(undefined, '7', 'Bloco 1', '101')).toBeNull();
    expect(idsCvDaUnidade(mapa, null, 'Bloco 1', '101')).toBeNull();
    expect(idsCvDaUnidade(mapa, '7', undefined, '101')).toBeNull();
    expect(idsCvDaUnidade(mapa, '7', 'Bloco 1', undefined)).toBeNull();
    expect(idsCvDaUnidade(mapa, '7', 'Bloco 1', '999')).toBeNull();
  });

  it('ignora unidade sem id no CV', () => {
    const semId: MapaEmpreendimento = {
      ...mapa,
      blocos: [{ fase: 'Fase 1', bloco: 'Bloco 1', unidades: [{ unidade: '5', bloco: 'Bloco 1', status: 'disponivel' }] }],
    };
    expect(idsCvDaUnidade(semId, '7', 'Bloco 1', '5')).toBeNull();
  });
});

describe('os ids do CV da unidade são garantidos em todo o wizard, não só na etapa Imóvel', () => {
  it('o hook preenche/limpa os ids a partir do mapa carregado', () => {
    const fonte = readFileSync('src/hooks/useGarantirIdsCvUnidade.ts', 'utf-8');
    expect(fonte).toContain('const ids = idsCvDaUnidade(mapa, idMapa, property.block, property.unit);');
    expect(fonte).toContain('}, [mapa, idMapa, property.block, property.unit, property.cv_idempreendimento, property.cv_idunidade]);');
  });
  it('o wizard (sempre montado) chama o hook', () => {
    const fonte = readFileSync('src/components/wizard/ProposalWizard.tsx', 'utf-8');
    expect(fonte).toContain('useGarantirIdsCvUnidade();');
  });
  it('a etapa Imóvel usa o mesmo cálculo no seletor', () => {
    const fonte = readFileSync('src/components/wizard/steps/PropertyStep.tsx', 'utf-8');
    expect(fonte).toContain('const ids = idsCvDaUnidade(mapa, idMapa, property.block, v);');
  });
});
