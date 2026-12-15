import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { montarReserva, type EntradaReserva } from '@/lib/reservaCv';

const base = (ajustes: EntradaReserva['ajustes'] = null): EntradaReserva => ({
  simulacao: {
    id: 'sim-1',
    status: 'aprovada',
    dados_completos: {
      property: { sale_value: 100000, appraisal_value: 100000 },
      approval_letter: {},
      simulation_params: { has_documentation: false, entry_ato: 10000, simulation_start_date: '2027-01-01' },
      flow: Array.from({ length: 9 }, (_, i) => ({ month: i + 1, date: `2027-${String(i + 2).padStart(2, '0')}-01`, proSolutoPayment: 10000 })),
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

describe('ajustes de vencimento e indexador por série', () => {
  it('sem ajustes, o vencimento calculado e o indexador vazio valem', () => {
    const r = montarReserva(base());
    expect(r.series.find((s) => s.tipo === 'Ato')?.dataInicial).toBe('2027-01-01');
    expect(r.series.every((s) => s.idindexador === null)).toBe(true);
  });

  it('aplica o novo vencimento e o indexador na série pela posição e pelo tipo', () => {
    const r = montarReserva(base({ '0:Ato': { dataInicial: '2027-03-10', idindexador: 0 } }));
    const ato = r.series[0];
    expect(ato.tipo).toBe('Ato');
    expect(ato.dataInicial).toBe('2027-03-10');
    expect(ato.idindexador).toBe(0);
    expect(r.ok).toBe(true);
  });

  it('não mexe no valor nem no total ao trocar vencimento', () => {
    const antes = montarReserva(base());
    const depois = montarReserva(base({ '0:Ato': { dataInicial: '2027-06-01' } }));
    expect(depois.resumo.totalPago).toBe(antes.resumo.totalPago);
  });

  it('bloqueia data inválida e indexador negativo', () => {
    const r = montarReserva(base({ '0:Ato': { dataInicial: '10/03/2027', idindexador: -1 } }));
    expect(r.ok).toBe(false);
    expect(r.bloqueios.join(' ')).toContain('vencimento da série Ato é inválida');
    expect(r.bloqueios.join(' ')).toContain('indexador da série Ato');
  });

  it('ajuste de uma posição que não existe é ignorado', () => {
    const r = montarReserva(base({ '9:Bônus': { dataInicial: '2027-06-01' } }));
    expect(r.ok).toBe(true);
  });
});

describe('telas e rotas dos ajustes', () => {
  it('a tela usa a regra de Parâmetros e salva só vencimento e indexador', () => {
    const fonte = readFileSync('src/components/simulacoes/ReservaCvSimulacaoDialog.tsx', 'utf-8');
    expect(fonte).toContain('podeConfigurarReservaCv(can)');
    expect(fonte).toContain('salvarAjustesCv(simulacao.id, ajustes)');
  });
  it('o corpo da série enviado ao CV leva o indexador', () => {
    expect(readFileSync('supabase/functions/_shared/cvreserva.ts', 'utf-8')).toContain('idindexadorSienge: s.idindexador ?? null');
  });
  it('a rota dos ajustes existe no servidor local', () => {
    expect(readFileSync('dev/cvLocal.ts', 'utf-8')).toContain("acao === 'ajustes'");
    expect(readFileSync('dev/cvReservaLocal.ts', 'utf-8')).toContain('ajustes: lerAjustes()');
  });
});
