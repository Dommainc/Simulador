import { describe, it, expect } from 'vitest';
import {
  montarReserva,
  codigoDoIndexador,
  indexadorDoCodigo,
  rotuloIndexador,
  CODIGO_INDEXADOR_REAL,
  type EntradaReserva,
} from '@/lib/reservaCv';

/** Venda 100 mil: ato 10 mil e 9 parcelas de 10 mil (Parcela Mensal fica na posição 1). */
const base = (ajustes: EntradaReserva['ajustes'] = null): EntradaReserva => ({
  simulacao: {
    id: 'sim-1',
    status: 'aprovada',
    dados_completos: {
      property: { sale_value: 100000, appraisal_value: 100000 },
      approval_letter: {},
      simulation_params: { has_documentation: false, entry_ato: 10000, simulation_start_date: '2027-01-01' },
      flow: Array.from({ length: 9 }, (_, i) => ({ month: i + 1, date: `2027-${String(i + 2).padStart(2, '0')}-10`, proSolutoPayment: 10000 })),
      clients: [],
    },
  },
  config: { idtabela: 31, idtipovenda: 1 },
  precadastro: { idpessoa_cv: 518 },
  corretor: { idcorretor_cv: 341 },
  unidadeCv: { idempreendimento: 7, idunidade: 4400, status: 'disponivel' },
  assinaturaCompleta: true,
  ajustes,
});

const mensais = (r: ReturnType<typeof montarReserva>) => r.series.filter((s) => s.tipo === 'Parcela Mensal');

describe('dividir a parcela mensal em partes', () => {
  it('sem partes, a parcela mensal segue inteira e o fluxo editável traz partes nulas', () => {
    const r = montarReserva(base());
    expect(mensais(r)).toHaveLength(1);
    expect(r.fluxo[1]).toMatchObject({ chave: '1:Parcela Mensal', quantidade: 9, partes: null });
  });

  it('divide em duas séries com vencimento e indexador próprios, sem mudar o total', () => {
    const antes = montarReserva(base());
    const r = montarReserva(base({
      '1:Parcela Mensal': {
        partes: [
          { quantidade: 4, dataInicial: '2027-02-10', idindexador: 0 },
          { quantidade: 5, dataInicial: '2027-08-10', idindexador: 1 },
        ],
      },
    }));
    expect(r.ok).toBe(true);
    const [primeira, segunda] = mensais(r);
    expect(primeira).toMatchObject({ quantidade: 4, valor: 10000, dataInicial: '2027-02-10', idindexador: 0, total: 40000 });
    expect(segunda).toMatchObject({ quantidade: 5, valor: 10000, dataInicial: '2027-08-10', idindexador: 1, total: 50000 });
    expect(r.resumo.totalPago).toBe(antes.resumo.totalPago);
    expect(r.fluxo[1].quantidade).toBe(9);
  });

  it('parte sem vencimento usa o vencimento da série', () => {
    const r = montarReserva(base({
      '1:Parcela Mensal': { partes: [{ quantidade: 4 }, { quantidade: 5, dataInicial: '2027-08-10' }] },
    }));
    expect(r.ok).toBe(true);
    expect(mensais(r)[0].dataInicial).toBe('2027-02-10');
    expect(mensais(r)[0].idindexador).toBeNull();
  });

  it('bloqueia quando a soma das partes não bate com a quantidade da série', () => {
    const r = montarReserva(base({ '1:Parcela Mensal': { partes: [{ quantidade: 4 }, { quantidade: 4 }] } }));
    expect(r.ok).toBe(false);
    expect(r.bloqueios.join(' ')).toContain('As partes da série Parcela Mensal somam 8 parcelas, mas a série tem 9');
  });

  it('bloqueia parte com zero parcela ou quantidade quebrada', () => {
    const zero = montarReserva(base({ '1:Parcela Mensal': { partes: [{ quantidade: 0 }, { quantidade: 9 }] } }));
    expect(zero.ok).toBe(false);
    expect(zero.bloqueios.join(' ')).toContain('pelo menos 1 parcela');
    const quebrada = montarReserva(base({ '1:Parcela Mensal': { partes: [{ quantidade: 4.5 }, { quantidade: 4.5 }] } }));
    expect(quebrada.ok).toBe(false);
  });

  it('bloqueia vencimento inválido numa parte', () => {
    const r = montarReserva(base({
      '1:Parcela Mensal': { partes: [{ quantidade: 4, dataInicial: '10/02/2027' }, { quantidade: 5 }] },
    }));
    expect(r.ok).toBe(false);
    expect(r.bloqueios.join(' ')).toContain('vencimento de uma parte da série Parcela Mensal é inválida');
  });

  it('uma lista de partes vazia equivale a não dividir', () => {
    const r = montarReserva(base({ '1:Parcela Mensal': { partes: [] } }));
    expect(mensais(r)).toHaveLength(1);
    expect(r.fluxo[1].partes).toBeNull();
  });
});

describe('códigos do indexador (Real padrão, INCC pendente)', () => {
  it('Real é o código 0 e é o que vale quando não há indexador salvo', () => {
    expect(codigoDoIndexador('real')).toBe(CODIGO_INDEXADOR_REAL);
    expect(indexadorDoCodigo(null)).toBe('real');
    expect(indexadorDoCodigo(undefined)).toBe('real');
    expect(indexadorDoCodigo(0)).toBe('real');
  });

  it('mostra o nome na tabela e um traço quando não há indexador', () => {
    expect(rotuloIndexador(0)).toBe('Real');
    expect(rotuloIndexador(null)).toBe('—');
    expect(rotuloIndexador(7)).toBe('código 7');
  });

  it('INCC é o código 2 no CV, e volta a ser INCC na tela (não Real)', () => {
    expect(codigoDoIndexador('incc')).toBe(2);
    expect(indexadorDoCodigo(2)).toBe('incc');
    expect(rotuloIndexador(2)).toBe('INCC');
  });

  it('o INCC entra no envio da série quando a parte é salva com ele', () => {
    const r = montarReserva(base({
      '1:Parcela Mensal': { partes: [{ quantidade: 4, dataInicial: '2027-02-10', idindexador: 0 }, { quantidade: 5, dataInicial: '2027-08-10', idindexador: 2 }] },
    }));
    expect(mensais(r).map((s) => s.idindexador)).toEqual([0, 2]);
  });
});
