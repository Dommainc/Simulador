import { describe, it, expect } from 'vitest';
import { serieInicialMaxima } from '@/lib/parcelasEntrada';

describe('série inicial com o máximo de parcelas', () => {
  it('divide o saldo igualmente pelo máximo do empreendimento', () => {
    expect(serieInicialMaxima(48000, 48)).toEqual({ valor: 1000, ultima: 1000, quantidade: 48 });
  });

  it('a sobra do arredondamento vai para a última parcela e a soma fecha', () => {
    const s = serieInicialMaxima(1000, 3)!;
    expect(s).toEqual({ valor: 333.33, ultima: 333.34, quantidade: 3 });
    expect(Math.round((s.valor * 2 + s.ultima) * 100)).toBe(100000);
  });

  it('sem saldo ou sem parcelas não cria série', () => {
    expect(serieInicialMaxima(0, 48)).toBeNull();
    expect(serieInicialMaxima(-10, 48)).toBeNull();
    expect(serieInicialMaxima(1000, 0)).toBeNull();
  });
});
