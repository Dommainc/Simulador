import { describe, it, expect } from 'vitest';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import { linhasDaTabela } from '@/lib/mapaValoresPdf';

/**
 * O PDF do mapa saía sem nenhuma linha quando as unidades não tinham valores
 * cadastrados na tabela local `unidade_valores` — o filtro descartava todas.
 * Agora todas as unidades entram, com "—" onde não há valor.
 *
 * O desenho da página (layout da simulação, fonte Poppins, degradê) precisa de
 * canvas e dos arquivos de fonte, que o jsdom não tem; aqui se testa o conteúdo
 * da tabela, que é onde o bug vivia.
 */

const unidades = [
  { bloco: 'Torre A', unidade: '101', status: 'disponivel' as const },
  { bloco: 'Torre A', unidade: '102', status: 'vendida' as const },
  { bloco: 'Torre A', unidade: '103', status: 'reservada' as const },
];

describe('linhasDaTabela (PDF da tabela de valores)', () => {
  it('inclui as unidades mesmo sem nenhum valor cadastrado (bug do PDF vazio)', () => {
    expect(linhasDaTabela(unidades, {} as ValoresMap)).toHaveLength(3);
  });

  it('mostra "—" nos valores ausentes em vez de omitir a linha', () => {
    const [bloco, unidade, status, venda, avaliacao] = linhasDaTabela(unidades, {} as ValoresMap)[0];
    expect(bloco).toBe('Torre A');
    expect(unidade).toBe('101');
    expect(status).toBe('Disponível');
    expect(venda).toBe('—');
    expect(avaliacao).toBe('—');
  });

  it('usa os valores cadastrados quando existem', () => {
    const valores = {
      'Torre A::102': {
        bloco: 'Torre A', unidade: '102', valor_venda: 250000, valor_avaliacao: 240000,
        area_total: null, area_privativa: null, vagas: null, tipo: null,
      },
    } as unknown as ValoresMap;

    const linha102 = linhasDaTabela(unidades, valores).find((r) => r[1] === '102')!;
    expect(linha102[3]).toContain('250.000');
    expect(linha102[4]).toContain('240.000');
  });

  it('ordena por bloco e unidade em ordem numérica', () => {
    const fora = [
      { bloco: 'Torre A', unidade: '110', status: 'disponivel' as const },
      { bloco: 'Torre A', unidade: '101', status: 'disponivel' as const },
      { bloco: 'Torre A', unidade: '20', status: 'disponivel' as const },
    ];
    expect(linhasDaTabela(fora, {} as ValoresMap).map((r) => r[1])).toEqual(['20', '101', '110']);
  });

  it('não altera a lista recebida ao ordenar', () => {
    const original = [
      { bloco: 'Torre B', unidade: '1', status: 'disponivel' as const },
      { bloco: 'Torre A', unidade: '1', status: 'disponivel' as const },
    ];
    linhasDaTabela(original, {} as ValoresMap);
    expect(original.map((u) => u.bloco)).toEqual(['Torre B', 'Torre A']);
  });
});
