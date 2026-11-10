import { describe, it, expect } from 'vitest';
import {
  LIMITE_MAXIMO_PARCELAS_ENTRADA,
  LIMITE_PADRAO_PARCELAS_ENTRADA,
  contarParcelas,
  lancamentoExcedeLimite,
  parcelasAposLancamento,
  parcelasAposSerie,
  parcelasDisponiveis,
} from '@/lib/parcelasEntrada';
import type { ManualFlowRow } from '@/hooks/useManualFlowEditor';

/** Fluxo de `meses` linhas; `parcelas` mapeia mês → valor já lançado na entrada. */
function fluxo(meses: number, parcelas: Record<number, number> = {}): ManualFlowRow[] {
  return Array.from({ length: meses }, (_, i) => {
    const month = i + 1;
    return {
      month,
      date: '',
      evolutionPercentage: 0,
      proSolutoPayment: 0,
      constructionFee: 0,
      total: 0,
      incomeCommitmentPercentage: 0,
      isConstructionFeeOverLimit: false,
      manualProSoluto: parcelas[month] ?? 0,
      manualConstructionFee: 0,
    };
  });
}

describe('limite de parcelas de entrada', () => {
  it('teto e padrão são 100', () => {
    expect(LIMITE_MAXIMO_PARCELAS_ENTRADA).toBe(100);
    expect(LIMITE_PADRAO_PARCELAS_ENTRADA).toBe(100);
  });

  it('conta só os meses com parcela lançada', () => {
    expect(contarParcelas(fluxo(12, { 2: 500, 5: 300, 9: 100 }))).toBe(3);
    expect(contarParcelas(fluxo(12))).toBe(0);
  });

  it('disponíveis é o limite menos o que já foi lançado, sem ficar negativo', () => {
    const f = fluxo(12, { 1: 100, 2: 100, 3: 100 });
    expect(parcelasDisponiveis(f, 5)).toBe(2);
    expect(parcelasDisponiveis(f, 3)).toBe(0);
    expect(parcelasDisponiveis(f, 1)).toBe(0);
  });

  describe('série', () => {
    it('conta cada mês criado dentro do horizonte', () => {
      expect(parcelasAposSerie(fluxo(24), { valor: 100, mesInicial: 1, quantidade: 10 })).toBe(10);
    });

    it('meses que já tinham parcela são substituídos, não somados', () => {
      // Parcelas nos meses 1 e 2; série de 3 a 7 cria 5 parcelas novas: total 7.
      const f = fluxo(12, { 1: 100, 2: 100 });
      expect(parcelasAposSerie(f, { valor: 200, mesInicial: 3, quantidade: 5 })).toBe(7);
      // Série de 1 a 5 substitui as duas existentes: total 5.
      expect(parcelasAposSerie(f, { valor: 200, mesInicial: 1, quantidade: 5 })).toBe(5);
    });

    it('meses depois do fim do fluxo não são criados e não contam', () => {
      expect(parcelasAposSerie(fluxo(12), { valor: 100, mesInicial: 10, quantidade: 10 })).toBe(3);
    });

    it('série com valor zero não altera a contagem', () => {
      const f = fluxo(12, { 1: 100 });
      expect(parcelasAposSerie(f, { valor: 0, mesInicial: 2, quantidade: 5 })).toBe(1);
    });
  });

  describe('lançamento na célula da tabela', () => {
    it('bloqueia um mês novo quando o limite já foi atingido', () => {
      const f = fluxo(12, { 1: 100, 2: 100, 3: 100 });
      expect(lancamentoExcedeLimite(f, 4, 50, 3)).toBe(true);
    });

    it('permite substituir o valor de um mês que já tem parcela', () => {
      const f = fluxo(12, { 1: 100, 2: 100, 3: 100 });
      expect(lancamentoExcedeLimite(f, 2, 300, 3)).toBe(false);
    });

    it('zerar um mês nunca excede', () => {
      const f = fluxo(12, { 1: 100, 2: 100, 3: 100 });
      expect(lancamentoExcedeLimite(f, 4, 0, 3)).toBe(false);
    });
  });

  describe('lançamento avulso', () => {
    it('um mês novo aumenta a contagem em 1', () => {
      expect(parcelasAposLancamento(fluxo(12, { 1: 100 }), 4, 200)).toBe(2);
    });

    it('substituir um mês que já tem parcela não aumenta a contagem', () => {
      expect(parcelasAposLancamento(fluxo(12, { 1: 100 }), 1, 200)).toBe(1);
    });

    it('zerar uma parcela diminui a contagem', () => {
      expect(parcelasAposLancamento(fluxo(12, { 1: 100, 2: 100 }), 2, 0)).toBe(1);
    });

    it('zerar um mês vazio não muda nada', () => {
      expect(parcelasAposLancamento(fluxo(12, { 1: 100 }), 5, 0)).toBe(1);
    });

    it('mês fora do fluxo não muda nada', () => {
      expect(parcelasAposLancamento(fluxo(12), 99, 200)).toBe(0);
    });
  });
});
