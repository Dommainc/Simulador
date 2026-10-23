import { describe, it, expect } from 'vitest';
import type { MapaEmpreendimento } from '@/types/mapa';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import { pavimentoDaUnidade, unidadesDoMapa } from '@/lib/mapaTabela';

const mapa = (unidades: any[]): MapaEmpreendimento => ({
  id_empreendimento: '1',
  nome: 'Teste',
  blocos: [{ fase: 'Fase 1', bloco: 'A', unidades }],
  totais: {} as any,
});

describe('pavimentoDaUnidade', () => {
  it('calcula sempre pelo número da unidade: os 2 últimos dígitos são a unidade, o resto é o andar', () => {
    expect(pavimentoDaUnidade('101')).toBe('1º');
    expect(pavimentoDaUnidade('201')).toBe('2º');
    expect(pavimentoDaUnidade('301')).toBe('3º');
    expect(pavimentoDaUnidade('1001')).toBe('10º');
    expect(pavimentoDaUnidade('1101')).toBe('11º');
    expect(pavimentoDaUnidade('1801')).toBe('18º');
    expect(pavimentoDaUnidade('1203')).toBe('12º');
  });

  it('abaixo de 100 é Térreo; sem dígito nenhum é null', () => {
    expect(pavimentoDaUnidade('05')).toBe('Térreo');
    expect(pavimentoDaUnidade('0')).toBe('Térreo');
    expect(pavimentoDaUnidade('Loja')).toBeNull();
  });

  it('com o código do bloco na frente ("BL 01-708"), usa só o número real da unidade', () => {
    expect(pavimentoDaUnidade('BL 01-708')).toBe('7º');
    expect(pavimentoDaUnidade('BL 01-101')).toBe('1º');
    expect(pavimentoDaUnidade('BL 01-1001')).toBe('10º');
    expect(pavimentoDaUnidade('BL 01-1801')).toBe('18º');
    expect(pavimentoDaUnidade('BL 02-05')).toBe('Térreo');
  });
});

describe('unidadesDoMapa', () => {
  it('ordena por bloco e unidade em ordem numérica', () => {
    const lista = unidadesDoMapa(mapa([
      { bloco: 'A', unidade: '110', status: 'disponivel' },
      { bloco: 'A', unidade: '20', status: 'disponivel' },
      { bloco: 'A', unidade: '101', status: 'disponivel' },
    ]), {} as ValoresMap);
    expect(lista.map((u) => u.unidade)).toEqual(['20', '101', '110']);
  });

  it('calcula o valor do m² quando há venda e área privativa', () => {
    const valores = {
      'A::101': { bloco: 'A', unidade: '101', valor_venda: 250000, valor_avaliacao: null, area_total: null, area_privativa: 50, vagas: 1, tipo: '2 quartos' },
    } as unknown as ValoresMap;
    const [u] = unidadesDoMapa(mapa([{ bloco: 'A', unidade: '101', status: 'disponivel' }]), valores);
    expect(u.valorM2).toBe(5000);
    expect(u.tipologia).toBe('2 quartos');
    expect(u.vagas).toBe('1');
  });

  it('valor do m² fica vazio quando falta área', () => {
    const valores = {
      'A::101': { bloco: 'A', unidade: '101', valor_venda: 250000, valor_avaliacao: null, area_total: null, area_privativa: null, vagas: null, tipo: null },
    } as unknown as ValoresMap;
    const [u] = unidadesDoMapa(mapa([{ bloco: 'A', unidade: '101', status: 'disponivel' }]), valores);
    expect(u.valorM2).toBeNull();
  });
});
