import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MapaEmpreendimento } from '@/types/mapa';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import { emLotes, lerDetalhe, parseNumeroBR } from '@/lib/mapaDetalhes';
import { unidadesDoMapa } from '@/lib/mapaTabela';

describe('parseNumeroBR', () => {
  it('lê números em formato brasileiro e simples', () => {
    expect(parseNumeroBR('44,37')).toBe(44.37);
    expect(parseNumeroBR('44.37')).toBe(44.37);
    expect(parseNumeroBR('1.044,37')).toBe(1044.37);
    expect(parseNumeroBR('2 vagas')).toBe(2);
    expect(parseNumeroBR('62 m²')).toBe(62);
  });

  it('vazio ou sem número vira null', () => {
    expect(parseNumeroBR('')).toBeNull();
    expect(parseNumeroBR(null)).toBeNull();
    expect(parseNumeroBR(undefined)).toBeNull();
    expect(parseNumeroBR('sem vaga')).toBeNull();
  });
});

describe('lerDetalhe', () => {
  it('converte a resposta do CV para os campos da tabela (não lê o "pavimento" do CV)', () => {
    expect(lerDetalhe({
      area_privativa: '44,04', area_comum: '22,07', area_total: '66,11',
      vagas_garagem: 'S/ VAGA', tipologia: '2Q', pavimento: '31',
    })).toEqual({
      areaPrivativa: 44.04, areaComum: 22.07, areaTotal: 66.11,
      vagas: 'S/ VAGA', tipologia: '2Q',
    });
  });

  it('campo vazio fica null e área zero é ignorada', () => {
    expect(lerDetalhe({ area_privativa: '0', area_comum: '', area_total: '', vagas_garagem: '', tipologia: '' }))
      .toEqual({ areaPrivativa: null, areaComum: null, areaTotal: null, vagas: null, tipologia: null });
  });
});

describe('emLotes', () => {
  it('divide a lista sem perder nem repetir itens', () => {
    expect(emLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(emLotes([], 50)).toEqual([]);
  });
});

describe('unidadesDoMapa com detalhes do CV', () => {
  const mapa: MapaEmpreendimento = {
    id_empreendimento: '1', nome: 'T', totais: {} as any,
    blocos: [{ fase: 'F', bloco: 'A', unidades: [{ id: 77, bloco: 'A', unidade: '101', status: 'disponivel' }] as any }],
  };
  const valores = {
    'A::101': { bloco: 'A', unidade: '101', valor_venda: 300000, valor_avaliacao: null, area_total: null, area_privativa: 40, vagas: 0, tipo: 'antigo' },
  } as unknown as ValoresMap;

  it('o dado do CV prevalece e alimenta o valor do m²; o andar vem sempre do número da unidade', () => {
    const [u] = unidadesDoMapa(mapa, valores, {
      '77': { areaPrivativa: 50, areaComum: null, areaTotal: null, vagas: '2 vagas', tipologia: '2 quartos' },
    });
    expect(u).toMatchObject({ areaPrivativa: 50, vagas: '2 vagas', tipologia: '2 quartos', pavimento: '1º', valorM2: 6000 });
  });

  it('sem detalhe do CV usa o que já existia', () => {
    const [u] = unidadesDoMapa(mapa, valores);
    expect(u).toMatchObject({ areaPrivativa: 40, vagas: '0', tipologia: 'antigo', pavimento: '1º' });
  });

  it('detalhe parcial completa só o que veio', () => {
    const [u] = unidadesDoMapa(mapa, valores, {
      '77': { areaPrivativa: null, areaComum: null, areaTotal: null, vagas: 'S/ VAGA', tipologia: null },
    });
    expect(u).toMatchObject({ areaPrivativa: 40, vagas: 'S/ VAGA', tipologia: 'antigo', pavimento: '1º' });
  });
});

describe('exportar PDF busca no CV antes de gerar', () => {
  const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

  it('o botão busca os detalhes (ou reaproveita os dos filtros) e só então gera o PDF', () => {
    const src = ler('src/pages/MapaDisponibilidade.tsx');
    expect(src).toContain('buscarDetalhesUnidades(idEmpreendimento!, ids)');
    expect(src).toContain('await qc.fetchQuery(consultaDetalhes(selectedId, mapa))');
    expect(src.indexOf('await qc.fetchQuery(consultaDetalhes(selectedId, mapa))')).toBeLessThan(src.indexOf('exportMapaValoresPdf(empNome'));
    expect(src).toContain('filtrarUnidades(unidadesDoMapa(mapa, valores, detalhes), filtros)');
  });

  it('a função cv-crm-unidade aceita lote sem mudar o modo unitário', () => {
    const fn = ler('supabase/functions/cv-crm-unidade/index.ts');
    expect(fn).toContain('Array.isArray(idsUnidade)');
    expect(fn).toContain('ids.length > 300');
    expect(fn).toContain('idEmpreendimento e idUnidade são obrigatórios');
    expect(fn).toContain('"Unauthorized"');
  });
});
