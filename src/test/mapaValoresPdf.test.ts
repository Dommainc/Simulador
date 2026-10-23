import { describe, it, expect } from 'vitest';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import type { MapaEmpreendimento } from '@/types/mapa';
import { COLUNAS_TABELA, linhasDaTabela, resumoPorStatus } from '@/lib/mapaValoresPdf';
import { unidadesDoMapa } from '@/lib/mapaTabela';

/**
 * O desenho da página (layout da simulação, fonte Poppins, degradê) precisa de
 * canvas e dos arquivos de fonte, que o jsdom não tem; aqui se testa o conteúdo
 * da tabela.
 */

const mapa = (unidades: any[]): MapaEmpreendimento => ({
  id_empreendimento: '1',
  nome: 'Teste',
  blocos: [{ fase: 'Fase 1', bloco: 'Torre A', unidades }],
  totais: {} as any,
});

const unidades = [
  { bloco: 'Torre A', unidade: '101', status: 'disponivel' },
  { bloco: 'Torre A', unidade: '102', status: 'vendida' },
  { bloco: 'Torre A', unidade: '103', status: 'reservada' },
];

describe('linhasDaTabela (PDF da tabela de valores)', () => {
  it('tem as 10 colunas definidas com o comercial (sem Pavimento e Valor do m²)', () => {
    expect(COLUNAS_TABELA).toEqual([
      'Bloco', 'Unidade', 'Tipologia', 'Área priv.', 'Área comum', 'Área total', 'Vagas', 'Status',
      'Valor de Venda', 'Valor de Avaliação',
    ]);
  });

  it('inclui todas as unidades mesmo sem valores cadastrados', () => {
    expect(linhasDaTabela(unidadesDoMapa(mapa(unidades), {} as ValoresMap))).toHaveLength(3);
  });

  it('mostra "—" no que falta em vez de omitir a linha', () => {
    const [linha] = linhasDaTabela(unidadesDoMapa(mapa(unidades), {} as ValoresMap));
    expect(linha).toEqual(['Torre A', '101', '—', '—', '—', '—', '—', 'Disponível', '—', '—']);
  });

  it('usa valores, área e tipologia quando existem', () => {
    const valores = {
      'Torre A::102': {
        bloco: 'Torre A', unidade: '102', valor_venda: 250000, valor_avaliacao: 240000,
        area_total: 65.5, area_privativa: 50, vagas: 1, tipo: '2 quartos',
      },
    } as unknown as ValoresMap;
    const linha = linhasDaTabela(unidadesDoMapa(mapa(unidades), valores)).find((r) => r[1] === '102')!;
    expect(linha[2]).toBe('2 quartos');
    expect(linha[3]).toBe('50');
    expect(linha[4]).toBe('—');
    expect(linha[5]).toBe('65,5');
    expect(linha[6]).toBe('1');
    expect(linha[8]).toContain('250.000');
    expect(linha[9]).toContain('240.000');
    expect(linha).toHaveLength(10);
  });

  it('prefere área comum, área total e vagas do CV CRM', () => {
    const m = mapa([{ id: 7, bloco: 'Torre A', unidade: '101', status: 'disponivel' }]);
    const detalhes = {
      '7': { areaPrivativa: 40, areaComum: 12.3, areaTotal: 52.3, vagas: '2 vagas', tipologia: null, pavimento: null },
    };
    const [linha] = linhasDaTabela(unidadesDoMapa(m, {} as ValoresMap, detalhes));
    expect(linha.slice(3, 7)).toEqual(['40', '12,3', '52,3', '2 vagas']);
  });

  it('mostra o texto de vagas do CV, inclusive "S/ VAGA"', () => {
    const m = mapa([{ id: 8, bloco: 'Torre A', unidade: '102', status: 'disponivel' }]);
    const detalhes = {
      '8': { areaPrivativa: null, areaComum: null, areaTotal: null, vagas: 'S/ VAGA', tipologia: null, pavimento: null },
    };
    const [linha] = linhasDaTabela(unidadesDoMapa(m, {} as ValoresMap, detalhes));
    expect(linha[6]).toBe('S/ VAGA');
  });

  it('ordena por bloco e unidade em ordem numérica', () => {
    const fora = [
      { bloco: 'Torre A', unidade: '110', status: 'disponivel' },
      { bloco: 'Torre A', unidade: '101', status: 'disponivel' },
      { bloco: 'Torre A', unidade: '20', status: 'disponivel' },
    ];
    expect(linhasDaTabela(unidadesDoMapa(mapa(fora), {} as ValoresMap)).map((r) => r[1])).toEqual(['20', '101', '110']);
  });

  it('resumo por status lista só os status presentes', () => {
    expect(resumoPorStatus(unidadesDoMapa(mapa(unidades), {} as ValoresMap))).toBe('Disponível: 1  ·  Reservada: 1  ·  Vendida: 1');
  });
});
