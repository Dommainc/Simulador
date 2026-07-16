import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';

/**
 * O PDF do mapa saía sem nenhuma linha quando as unidades não tinham valores
 * cadastrados na tabela local `unidade_valores` — o filtro descartava todas.
 * Agora todas as unidades entram, com "—" onde não há valor.
 */

// Captura as linhas entregues ao autoTable
const autoTableSpy = vi.fn();

vi.mock('jspdf-autotable', () => ({ default: (...args: unknown[]) => autoTableSpy(...args) }));
vi.mock('@/assets/logo_branca.png', () => ({ default: 'data:image/png;base64,AAA' }));
vi.mock('jspdf', () => ({
  default: class {
    internal = { getCurrentPageInfo: () => ({ pageNumber: 1 }), pages: [null, {}], pageSize: { height: 297 } };
    setFillColor() {} rect() {} addImage() {} setFont() {} setFontSize() {}
    setTextColor() {} text() {} save() {}
  },
}));

const { exportMapaValoresPdf } = await import('@/lib/mapaValoresPdf');

const unidades = [
  { bloco: 'Torre A', unidade: '101', status: 'disponivel' as const },
  { bloco: 'Torre A', unidade: '102', status: 'vendida' as const },
  { bloco: 'Torre A', unidade: '103', status: 'reservada' as const },
];

const bodyOf = () => autoTableSpy.mock.calls[0][1].body as string[][];

describe('exportMapaValoresPdf', () => {
  beforeEach(() => {
    autoTableSpy.mockClear();
    global.fetch = vi.fn().mockRejectedValue(new Error('sem logo no teste')) as never;
  });

  it('inclui as unidades mesmo sem nenhum valor cadastrado (bug do PDF vazio)', async () => {
    await exportMapaValoresPdf('Prime Caxias', unidades, {} as ValoresMap);
    expect(bodyOf()).toHaveLength(3);
  });

  it('mostra "—" nos valores ausentes em vez de omitir a linha', async () => {
    await exportMapaValoresPdf('Prime Caxias', unidades, {} as ValoresMap);
    const [bloco, unidade, status, venda, avaliacao] = bodyOf()[0];
    expect(bloco).toBe('Torre A');
    expect(unidade).toBe('101');
    expect(status).toBe('Disponível');
    expect(venda).toBe('—');
    expect(avaliacao).toBe('—');
  });

  it('usa os valores cadastrados quando existem', async () => {
    const valores = {
      'Torre A::102': {
        bloco: 'Torre A', unidade: '102', valor_venda: 250000, valor_avaliacao: 240000,
        area_total: null, area_privativa: null, vagas: null, tipo: null,
      },
    } as unknown as ValoresMap;

    await exportMapaValoresPdf('Prime Caxias', unidades, valores);
    const linha102 = bodyOf().find((r) => r[1] === '102')!;
    expect(linha102[3]).toContain('250.000');
    expect(linha102[4]).toContain('240.000');
  });

  it('ordena por bloco e unidade em ordem numérica', async () => {
    const fora = [
      { bloco: 'Torre A', unidade: '110', status: 'disponivel' as const },
      { bloco: 'Torre A', unidade: '101', status: 'disponivel' as const },
      { bloco: 'Torre A', unidade: '20', status: 'disponivel' as const },
    ];
    await exportMapaValoresPdf('Prime Caxias', fora, {} as ValoresMap);
    expect(bodyOf().map((r) => r[1])).toEqual(['20', '101', '110']);
  });
});
