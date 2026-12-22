import { describe, it, expect } from 'vitest';
import { linhasDoPdfRapido, valoresDoPdfRapido, type DadosPdfRapido } from '@/lib/pdfSimulacaoRapida';

const mes = (month: number, entrada: number, taxa: number, financiamento = false) => ({
  month, date: `2027-${String(((month - 1) % 12) + 1).padStart(2, '0')}-15`, entrada, taxa, financiamento,
});

describe('PDF da simulação rápida: linhas do fluxo', () => {
  it('junta meses seguidos com os mesmos valores numa faixa', () => {
    const l = linhasDoPdfRapido([mes(1, 1000, 0), mes(2, 1000, 0), mes(3, 1000, 0), mes(4, 500, 0)]);
    expect(l.map((x) => x.meses)).toEqual(['1–3', '4']);
    expect(l[0]).toMatchObject({ entrada: 1000, total: 1000 });
    expect(l[0].datas).toBe('01/2027 a 03/2027');
  });

  it('não junta quando a taxa muda ou quando há mês pulado', () => {
    const l = linhasDoPdfRapido([mes(1, 1000, 10), mes(2, 1000, 20), mes(4, 1000, 20)]);
    expect(l.map((x) => x.meses)).toEqual(['1', '2', '4']);
  });

  it('deixa de fora os meses sem entrada nem taxa e separa a prestação do financiamento', () => {
    const l = linhasDoPdfRapido([mes(1, 0, 0), mes(2, 0, 800, true), mes(3, 0, 800, false)]);
    expect(l.map((x) => [x.meses, x.financiamento])).toEqual([['2', true], ['3', false]]);
  });
});

describe('PDF da simulação rápida: quadro de valores', () => {
  const base: DadosPdfRapido = {
    empreendimento: 'LIV', valorVenda: 300000, desconto: 0, valorFinal: 300000, financiamento: 200000,
    subsidio: 0, fgts: 0, documentacao: 0, ato: 5000, proSoluto: 95000, renda: 0, tetoMensal: 0, fluxo: [],
  };

  it('mostra o desconto e o valor final quando há desconto', () => {
    const rotulos = valoresDoPdfRapido({ ...base, desconto: 10000, valorFinal: 290000 }).map(([r]) => r);
    expect(rotulos).toEqual(['Valor de venda', 'Desconto', 'Valor final', 'Financiamento', 'Ato', 'Pró-soluto a parcelar']);
  });

  it('sem desconto, sem subsídio e sem renda, essas linhas não aparecem', () => {
    const rotulos = valoresDoPdfRapido(base).map(([r]) => r);
    expect(rotulos).not.toContain('Desconto');
    expect(rotulos).not.toContain('Subsídio');
    expect(rotulos).not.toContain('Teto mensal');
  });
});
