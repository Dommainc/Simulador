import { describe, it, expect } from 'vitest';
import {
  LIMITE_MAXIMO_PARCELAS_ENTRADA,
  LIMITE_PADRAO_PARCELAS_ENTRADA,
  MES_MAXIMO_FLUXO,
  contarParcelas,
  lancamentoExcedeLimite,
  parcelasAposLancamento,
  parcelasAposSerie,
  parcelasDisponiveis,
  serieCabeNoLimite,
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
  it('teto é 500 e padrão continua 100', () => {
    expect(LIMITE_MAXIMO_PARCELAS_ENTRADA).toBe(500);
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

    it('meses depois do fim do fluxo contam, porque o fluxo é estendido para recebê-los', () => {
      expect(parcelasAposSerie(fluxo(12), { valor: 100, mesInicial: 10, quantidade: 10 })).toBe(10);
    });

    it('só o que passa do prazo máximo fica de fora', () => {
      expect(parcelasAposSerie(fluxo(12), { valor: 100, mesInicial: MES_MAXIMO_FLUXO - 1, quantidade: 10 })).toBe(2);
    });

    it('série com valor zero não altera a contagem', () => {
      const f = fluxo(12, { 1: 100 });
      expect(parcelasAposSerie(f, { valor: 0, mesInicial: 2, quantidade: 5 })).toBe(1);
    });
  });

  describe('série no limite', () => {
    // Limite 5, já com parcelas nos meses 1 a 4.
    const f = fluxo(60, { 1: 100, 2: 100, 3: 100, 4: 100 });

    it('bloqueia uma série maior que as vagas', () => {
      expect(serieCabeNoLimite(f, { valor: 500, mesInicial: 5, quantidade: 12 }, 5)).toBe(false);
    });

    it('aceita a série que cabe nas vagas', () => {
      expect(serieCabeNoLimite(f, { valor: 500, mesInicial: 5, quantidade: 1 }, 5)).toBe(true);
    });

    it('aceita a série que substitui parcelas já lançadas', () => {
      expect(serieCabeNoLimite(f, { valor: 500, mesInicial: 1, quantidade: 5 }, 5)).toBe(true);
    });

    it('bloqueia uma série que passa do mês do limite', () => {
      expect(serieCabeNoLimite(f, { valor: 500, mesInicial: 5, quantidade: 2 }, 5)).toBe(false);
    });

    it('bloqueia uma série que começa depois do mês do limite, mesmo com vagas', () => {
      expect(serieCabeNoLimite(fluxo(60), { valor: 500, mesInicial: 10, quantidade: 1 }, 5)).toBe(false);
    });
  });

  describe('série que começa tarde', () => {
    it('série de 20 parcelas a partir do mês 60 cabe no limite de 100, mesmo num fluxo de 60 meses', () => {
      expect(serieCabeNoLimite(fluxo(60), { valor: 300, mesInicial: 60, quantidade: 20 }, 100)).toBe(true);
    });

    it('LIV (limite 48) não aceita série que passa do mês 48, mesmo com o fluxo de 60 meses', () => {
      expect(serieCabeNoLimite(fluxo(60), { valor: 300, mesInicial: 1, quantidade: 48 }, 48)).toBe(true);
      expect(serieCabeNoLimite(fluxo(60), { valor: 300, mesInicial: 1, quantidade: 60 }, 48)).toBe(false);
      expect(serieCabeNoLimite(fluxo(60), { valor: 300, mesInicial: 13, quantidade: 48 }, 48)).toBe(false);
    });

    it('a série continua limitada pelo limite do empreendimento, não pelo fim do fluxo', () => {
      expect(serieCabeNoLimite(fluxo(60), { valor: 300, mesInicial: 60, quantidade: 20 }, 15)).toBe(false);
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

    it('bloqueia um mês depois do prazo do limite, mesmo sem parcelas lançadas', () => {
      // LIV: limite de 48. O fluxo mostra 60 meses, mas a entrada vai só até o mês 48.
      const f = fluxo(60);
      expect(lancamentoExcedeLimite(f, 48, 500, 48)).toBe(false);
      expect(lancamentoExcedeLimite(f, 49, 500, 48)).toBe(true);
      expect(lancamentoExcedeLimite(f, 60, 500, 48)).toBe(true);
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

    it('mês além do fim do fluxo conta como parcela nova, porque o fluxo é estendido', () => {
      expect(parcelasAposLancamento(fluxo(12), 99, 200)).toBe(1);
    });

    it('mês além do prazo máximo não conta', () => {
      expect(parcelasAposLancamento(fluxo(12), MES_MAXIMO_FLUXO + 1, 200)).toBe(0);
    });
  });
});
