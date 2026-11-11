import { describe, it, expect } from 'vitest';
import { generateIncomeBasedProSolutoFlow, calculateProSolutoSummary } from '@/lib/proSolutoCalculations';
import { getMonthIndexFromDate } from '@/data/empreendimentos';
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import type { Property, ApprovalLetter, SimulationParams } from '@/types/proposal';

/**
 * Regras do fluxo de pagamento acordadas com o setor comercial:
 *
 *  - O parcelamento da entrada (pró-soluto) é preenchido MANUALMENTE pelo corretor.
 *    O sistema não distribui mais as parcelas automaticamente; devolve a coluna
 *    zerada e o valor total a distribuir.
 *  - A taxa de obra é cobrada durante a construção (evolução entre 0% e 100%).
 *  - A prestação de financiamento entra somente quando a obra termina, e a partir
 *    daí acompanha o cliente até o fim do fluxo.
 *  - Taxa de obra e prestação nunca incidem no mesmo mês.
 */

const property: Property = {
  empreendimento_id: 'test', empreendimento_name: 'T', block: 'A', unit: '101',
  sale_value: 256000, appraisal_value: 275000,
};

const approvalLetter: ApprovalLetter = {
  approved_value: 200000, subsidy: 0, fgts: 0, entry_value: 56000,
  financed_value: 200000, first_installment: 1315, bank: 'CAIXA',
  amortization_system: 'SAC', approval_observation: 'Cliente Aprovado',
};

const simulationParams: SimulationParams = {
  simulation_start_date: '2026-01-01', construction_months: 30,
  construction_rate: 0.009, entry_bands: [], construction_phases: [],
  apply_annual_adjustment: false, has_documentation: false, discount: 0,
  has_guarantor: false, entry_ato: 5000, construction_start_month: 2,
  payment_day: 15, financing_interest_rate: 9, modalidade: 'MCMV',
};

// Curva de obra no formato em que ela é realmente cadastrada: evolui até 99% e
// termina com alguns meses a 100%, sem nada depois disso. Conferido contra os
// seis empreendimentos em produção — em todos, o último mês a 100% é também o
// último mês cadastrado (ex.: Prime Caxias 42→44, Seleto Primavera 29→33).
//
// O fixture anterior empilhava 40 meses de 100% após a obra, o que não existe no
// cadastro e escondia a regra de início da prestação.
const evolucao: number[] = [];
for (let i = 0; i < 30; i++) evolucao.push(Math.min(99, Math.round(((i + 1) / 30) * 99)));
for (let i = 0; i < 4; i++) evolucao.push(100);

/** Último mês a 100% na curva cadastrada (índice 33 → mês 34 do fluxo). */
const ULTIMO_INDICE_EM_100 = evolucao.length - 1;

const empreendimento: EmpreendimentoData = {
  id: 'test', name: 'T', constructionMonths: 30,
  startDate: '2026-01-01', monthlyEvolutionPercentages: evolucao,
};

const RENDA = 8000;

const summary = calculateProSolutoSummary(property, approvalLetter, simulationParams);
const resultado = generateIncomeBasedProSolutoFlow(
  summary, simulationParams, RENDA, property, empreendimento,
);

describe('Fluxo de pagamento', () => {
  it('o limite de parcelas do empreendimento não muda o tamanho do fluxo', () => {
    const com100 = generateIncomeBasedProSolutoFlow(
      summary, simulationParams, RENDA, property, { ...empreendimento, maxParcelasEntrada: 100 },
    );
    const com20 = generateIncomeBasedProSolutoFlow(
      summary, simulationParams, RENDA, property, { ...empreendimento, maxParcelasEntrada: 20 },
    );
    expect(com100.flow).toHaveLength(resultado.flow.length);
    expect(com20.flow).toHaveLength(resultado.flow.length);
  });

  it('estende o fluxo, com os encargos calculados, quando uma parcela cai além do fim', () => {
    const base = resultado.flow.length;
    const estendido = generateIncomeBasedProSolutoFlow(
      summary, simulationParams, RENDA, property, empreendimento, base + 40,
    );
    expect(estendido.flow).toHaveLength(base + 40);
    // A prestação segue nos meses novos, e as linhas existentes não mudam.
    expect(estendido.flow[base + 39].financingInstallment).toBeGreaterThan(0);
    expect(estendido.flow.slice(0, base)).toEqual(resultado.flow);
  });

  it('devolve a coluna de pró-soluto zerada, para preenchimento manual', () => {
    const comValor = resultado.flow.filter(r => r.proSolutoPayment > 0.001).map(r => r.month);
    expect(comValor, `meses com pró-soluto automático: ${comValor.join(', ')}`).toEqual([]);
  });

  it('informa o pró-soluto total como saldo a distribuir', () => {
    expect(summary.proSolutoReal).toBeGreaterThan(0);
    expect(resultado.residualBalance).toBeCloseTo(summary.proSolutoReal, 2);
    expect(resultado.totalPaid).toBe(0);
  });

  it('não gera mais balões automáticos', () => {
    expect(resultado.balloonPayments).toEqual([]);
    expect(resultado.hasBalloonPayments).toBe(false);
  });

  it('nunca cobra taxa de obra e prestação de financiamento no mesmo mês', () => {
    const sobrepostos = resultado.flow
      .filter(r => r.constructionFee > 0.001 && (r.financingInstallment ?? 0) > 0.001)
      .map(r => r.month);
    expect(sobrepostos, `meses com os dois encargos: ${sobrepostos.join(', ')}`).toEqual([]);
  });

  it('só inicia a prestação depois que a taxa de obra termina', () => {
    const ultimoMesComTaxa = Math.max(
      ...resultado.flow.filter(r => r.constructionFee > 0.001).map(r => r.month),
    );
    const primeiroMesComPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    expect(primeiroMesComPrestacao).toBeGreaterThan(ultimoMesComTaxa);
  });

  it('mantém a prestação até o fim do fluxo, sem interromper', () => {
    const inicio = resultado.flow.findIndex(r => r.isFinancingInstallmentMonth);
    expect(inicio, 'nenhum mês de financiamento no cenário').toBeGreaterThan(-1);

    const interrompidos = resultado.flow
      .slice(inicio)
      .filter(r => !r.isFinancingInstallmentMonth || (r.financingInstallment ?? 0) <= 0)
      .map(r => r.month);
    expect(interrompidos, `meses sem prestação após o início: ${interrompidos.join(', ')}`).toEqual([]);
  });

  it('começa a prestação um mês após o último 100% da evolução cadastrada', () => {
    // O mês do fluxo correspondente ao último índice da curva é derivado pela
    // mesma função que o motor usa, e não cravado: o array de evolução é
    // indexado a partir de JANEIRO do ano de início do empreendimento, não do
    // início da simulação, então a correspondência não é mês = índice + 1.
    const mesDoUltimo100 = resultado.flow.find(
      r => getMonthIndexFromDate(empreendimento, new Date(r.date + 'T12:00:00')) === ULTIMO_INDICE_EM_100,
    )?.month;

    expect(mesDoUltimo100, 'nenhum mês do fluxo cai no último índice da curva').toBeDefined();

    const primeiroMesComPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    expect(primeiroMesComPrestacao).toBe(mesDoUltimo100! + 1);
  });

  it('não cobra prestação enquanto ainda há mês de obra cadastrado', () => {
    const primeiroMesComPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    // Todo mês do fluxo dentro da curva cadastrada precisa estar livre de
    // prestação — é o que separa "obra em andamento" de "obra entregue".
    const dentroDaCurvaComPrestacao = resultado.flow
      .filter(r => {
        const idx = getMonthIndexFromDate(empreendimento, new Date(r.date + 'T12:00:00'));
        return idx >= 0 && idx <= ULTIMO_INDICE_EM_100 && r.isFinancingInstallmentMonth;
      })
      .map(r => r.month);

    expect(dentroDaCurvaComPrestacao, `meses de obra com prestação: ${dentroDaCurvaComPrestacao.join(', ')}`).toEqual([]);
    expect(primeiroMesComPrestacao).toBeGreaterThan(0);
  });

  it('não antecipa a prestação para o primeiro mês a 100%', () => {
    // A curva fica em 100% por 4 meses. A regra é o ÚLTIMO deles, não o primeiro
    // — antecipar cobraria prestação durante meses que ainda são de obra.
    const primeiroMesComPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    const primeiroMesEm100 = resultado.flow.find(r => r.evolutionPercentage === 100)!.month;
    expect(primeiroMesComPrestacao).toBeGreaterThan(primeiroMesEm100);
  });

  it('usa a Primeira Prestação estimada como valor da parcela de financiamento', () => {
    const comPrestacao = resultado.flow.filter(r => r.isFinancingInstallmentMonth);
    expect(comPrestacao.length).toBeGreaterThan(0);
    for (const linha of comPrestacao) {
      expect(linha.financingInstallment).toBeCloseTo(approvalLetter.first_installment, 2);
    }
  });

  it('não deixa nenhum mês sem cobrança entre a taxa de obra e a prestação', () => {
    // O buraco que motivou a mudança: as curvas cadastradas terminam com vários
    // meses a 100%, e a taxa parava nos 100% enquanto a prestação só começava
    // depois do ÚLTIMO deles. Sobravam meses zerados no meio do fluxo entregue
    // ao cliente.
    const primeiroComTaxa = Math.min(
      ...resultado.flow.filter(r => r.constructionFee > 0.001).map(r => r.month),
    );
    const primeiraPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );

    const vazios = resultado.flow
      .filter(r => r.month > primeiroComTaxa && r.month < primeiraPrestacao)
      .filter(r => r.constructionFee <= 0.001 && (r.financingInstallment ?? 0) <= 0.001)
      .map(r => r.month);

    expect(vazios, `meses sem cobrança: ${vazios.join(', ')}`).toEqual([]);
  });

  it('cobra taxa de obra também nos meses a 100%, até a prestação assumir', () => {
    const mesesEm100ComTaxa = resultado.flow
      .filter(r => r.evolutionPercentage === 100 && !r.isFinancingInstallmentMonth)
      .filter(r => r.month >= 2);

    expect(mesesEm100ComTaxa.length, 'cenário sem meses a 100% antes da prestação').toBeGreaterThan(0);
    for (const linha of mesesEm100ComTaxa) {
      // A 100% a fórmula vale primeira prestação × 1,00 + 50.
      expect(linha.constructionFee).toBeCloseTo(approvalLetter.first_installment + 50, 2);
    }
  });

  it('encerra a taxa de obra exatamente onde a prestação começa', () => {
    const ultimoComTaxa = Math.max(
      ...resultado.flow.filter(r => r.constructionFee > 0.001).map(r => r.month),
    );
    const primeiraPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    expect(primeiraPrestacao).toBe(ultimoComTaxa + 1);
  });

  it('marca o Habite-se no mês em que a prestação começa', () => {
    // Antes o rótulo caía no primeiro mês a 100% da curva. Como as curvas ficam
    // vários meses em 100% antes de a prestação assumir, ele apontava a entrega
    // para meses antes de ela valer no fluxo.
    const comHabiteSe = resultado.flow.filter(r => r.notes === 'Previsão de Habite-se');
    expect(comHabiteSe.length, 'o Habite-se deve aparecer uma vez só').toBe(1);

    const primeiraPrestacao = Math.min(
      ...resultado.flow.filter(r => r.isFinancingInstallmentMonth).map(r => r.month),
    );
    expect(comHabiteSe[0].month).toBe(primeiraPrestacao);
  });

  it('os demais meses de financiamento seguem rotulados como prestação', () => {
    const prestacoes = resultado.flow.filter(r => r.isFinancingInstallmentMonth);
    const depoisDoPrimeiro = prestacoes.slice(1);
    expect(depoisDoPrimeiro.length).toBeGreaterThan(0);
    for (const linha of depoisDoPrimeiro) {
      expect(linha.notes).toBe('Prestação de financiamento');
    }
  });

  it('considera o encargo do mês no comprometimento de renda', () => {
    const mesObra = resultado.flow.find(r => r.constructionFee > 0.001)!;
    expect(mesObra.incomeCommitmentPercentage).toBeCloseTo((mesObra.constructionFee / RENDA) * 100, 1);

    const mesFinanciado = resultado.flow.find(r => r.isFinancingInstallmentMonth)!;
    expect(mesFinanciado.incomeCommitmentPercentage)
      .toBeCloseTo(((mesFinanciado.financingInstallment ?? 0) / RENDA) * 100, 1);
  });
});
