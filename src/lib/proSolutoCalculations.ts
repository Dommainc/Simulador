import type { ApprovalLetter, SimulationParams, Property, Client } from '@/types/proposal';
import { 
  getEmpreendimentoById, 
  calculateMonthlyConstructionFee,
  getMonthlyEvolutionPercentage,
  getMonthIndexFromDate,
  type EmpreendimentoData,
} from '@/data/empreendimentos';
import { buildPaymentDate, parseDataLocal } from '@/lib/calculations';

/**
 * Recoloca as datas de um fluxo salvo a partir de um novo início (mês 1 = mês do início).
 * Os valores não mudam. Usado ao abrir ou duplicar: o fluxo guardado traz as datas antigas.
 */
export function redatarFluxo<T extends { month: number; date: string }>(fluxo: T[], inicio: string, diaDoVencimento = 15): T[] {
  const base = parseDataLocal(inicio);
  return fluxo.map((linha) => {
    const alvo = base.getMonth() + (linha.month - 1);
    const data = buildPaymentDate(base.getFullYear() + Math.floor(alvo / 12), alvo % 12, diaDoVencimento);
    return { ...linha, date: data.toISOString().split('T')[0] };
  });
}

export interface ProSolutoFlowRow {
  month: number;
  date: string;
  evolutionPercentage: number; // % Evolução informativo
  proSolutoPayment: number;
  constructionFee: number;
  total: number;
  incomeCommitmentPercentage: number;
  isConstructionFeeOverLimit: boolean; // Alert when construction fee alone exceeds income ceiling
  notes?: string;
  /** true quando evolutionPercentage > 100 (fase de evolução acima do normal) */
  isHighEvolutionPhase?: boolean;
  /** true para meses com evolução = 100% que seguem uma fase >100% → início do financiamento */
  isFinancingInstallmentMonth?: boolean;
  /** valor da primeira prestação do financiamento nesse mês */
  financingInstallment?: number;
}

export interface ProSolutoSummary {
  saleValue: number;
  appraisalValue: number;
  subsidy: number;
  fgts: number;
  discount: number;
  documentationCost: number;
  entryAto: number; // Valor pago no ato (entrada)
  valorFinalVenda: number; // Valor Final de Venda (antigo entryValue)
  proSolutoReal: number; // Pró-Soluto Real = (Venda - Financiamento - Subsídio - FGTS - Desconto + Documentação) - Ato
  financedValue: number;
  firstInstallment: number; // Primeira prestação para cálculo da taxa de obra
  // Campos legados para compatibilidade
  entryValue: number;
  proSolutoTotal: number;
}

export interface BalloonPayment {
  month: number;
  date: string;
  amount: number;
  label: string;
}

export interface IncomeBasedFlowResult {
  flow: ProSolutoFlowRow[];
  totalPaid: number;
  residualBalance: number;
  hasResidualBalance: boolean;
  monthlyIncomeCeiling: number;
  commitmentPercentage: number;
  balloonPayments: BalloonPayment[];
  hasBalloonPayments: boolean;
}

export interface EntradaProSoluto {
  documentationCost: number;
  /** Saldo a pagar na entrada: parte financiada e subsídio/FGTS já descontados, mais a documentação. */
  totalAPagar: number;
  /** Ato efetivamente aplicado: o valor digitado, limitado ao total a pagar. */
  atoEfetivo: number;
  /** Pró-Soluto Real: o que ainda falta parcelar no fluxo (nunca negativo). */
  proSolutoReal: number;
}

interface ParametrosProSoluto {
  saleValue: number;
  appraisalValue: number;
  financedValue: number;
  subsidy: number;
  fgts: number;
  discount: number;
  entryAto: number;
  hasDocumentation: boolean;
}

const arredondarCentavos = (valor: number) => Math.round(valor * 100) / 100;

/**
 * Regra única da entrada. A documentação (5% da avaliação) faz parte do que o
 * cliente paga na entrada, então entra no total a pagar antes do Ato: o Ato cobre
 * primeiro a documentação e depois o saldo. O Pró-Soluto é o que sobra.
 */
export function calcularProSoluto(params: ParametrosProSoluto): EntradaProSoluto {
  const documentationCost = params.hasDocumentation ? params.appraisalValue * 0.05 : 0;
  const saldo = Math.max(0, params.saleValue - params.financedValue - params.subsidy - params.fgts - params.discount);
  const totalAPagar = arredondarCentavos(saldo + documentationCost);
  const atoEfetivo = arredondarCentavos(Math.min(Math.max(0, params.entryAto), totalAPagar));
  const proSolutoReal = arredondarCentavos(totalAPagar - atoEfetivo);
  return { documentationCost, totalAPagar, atoEfetivo, proSolutoReal };
}

export function calculateProSolutoSummary(
  property: Property,
  approvalLetter: ApprovalLetter,
  simulationParams: SimulationParams
): ProSolutoSummary {
  const saleValue = property.sale_value || 0;
  const appraisalValue = property.appraisal_value || 0;
  const subsidy = approvalLetter.subsidy || 0;
  const fgts = approvalLetter.fgts || 0;
  const financedValue = approvalLetter.financed_value || 0;
  const firstInstallment = approvalLetter.first_installment || 0;

  const totalDiscount = simulationParams.discount || 0;

  // Valor Final de Venda = Venda - Desconto (documentação NÃO é somada)
  const valorFinalVenda = Math.max(0, saleValue - totalDiscount);

  const { documentationCost, atoEfetivo: entryAto, proSolutoReal } = calcularProSoluto({
    saleValue,
    appraisalValue,
    financedValue,
    subsidy,
    fgts,
    discount: totalDiscount,
    entryAto: simulationParams.entry_ato || 0,
    hasDocumentation: !!simulationParams.has_documentation,
  });

  // Valores legados para compatibilidade
  const entryValue = saleValue - subsidy - fgts - totalDiscount; // valor antigo para compatibilidade
  const proSolutoTotal = proSolutoReal;
  
  return {
    saleValue,
    appraisalValue,
    subsidy,
    fgts,
    discount: totalDiscount,
    documentationCost,
    entryAto,
    valorFinalVenda,
    proSolutoReal,
    financedValue,
    firstInstallment,
    // Legado
    entryValue,
    proSolutoTotal,
  };
}

/**
 * Calculate income commitment percentage based on guarantor status
 * @param hasGuarantor - Whether the client has a guarantor
 * @returns Commitment percentage (30% or 35%)
 */
export function getCommitmentPercentage(hasGuarantor: boolean): number {
  return hasGuarantor ? 35 : 30;
}

/**
 * Calculate the monthly income ceiling for payments
 * @param totalFamilyIncome - Total family gross income
 * @param hasGuarantor - Whether the client has a guarantor
 * @returns The maximum monthly payment the client can afford
 */
export function calculateMonthlyIncomeCeiling(
  totalFamilyIncome: number,
  hasGuarantor: boolean
): number {
  const percentage = getCommitmentPercentage(hasGuarantor);
  return (totalFamilyIncome * percentage) / 100;
}

/**
 * Generate payment flow based on income commitment rules
 * The Pro Soluto payment is calculated as: Ceiling - Construction Fee
 * This ensures the total never exceeds the client's income limit
 */
export function generateIncomeBasedProSolutoFlow(
  summary: ProSolutoSummary,
  simulationParams: SimulationParams,
  totalFamilyIncome: number,
  property: Property,
  empreendimentoOverride?: EmpreendimentoData,
  mesesMinimos = 0
): IncomeBasedFlowResult {
  const { simulation_start_date, has_guarantor, payment_day = 15, financing_interest_rate = 9 } = simulationParams;
  // Taxa de Obra always starts 60 days (2 months) after simulation date
  const construction_start_month = 2;
  
  // parseDataLocal e não `new Date(...)`: a data vem como 'AAAA-MM-01' e era
  // lida como meia-noite UTC, caindo no último dia do mês ANTERIOR em UTC−3.
  // O `+ month` abaixo compensava esse deslocamento sem que isso estivesse
  // escrito em lugar nenhum — o cálculo dependia do fuso do navegador.
  const startDate = parseDataLocal(simulation_start_date);
  const empreendimento = empreendimentoOverride || getEmpreendimentoById(property.empreendimento_id || '');
  const constructionMonths = empreendimento?.constructionMonths || simulationParams.construction_months;
  
  const commitmentPercentage = getCommitmentPercentage(has_guarantor);
  const monthlyIncomeCeiling = calculateMonthlyIncomeCeiling(totalFamilyIncome, has_guarantor);
  
  // Calculate the offset between simulation start and empreendimento calendar start
  // The evolution array starts from January of the start_date's year
  let constructionOffset = 0;
  if (empreendimento?.startDate) {
    const empStartYear = parseDataLocal(empreendimento.startDate).getFullYear();
    const calendarBase = new Date(empStartYear, 0, 1); // January 1st of that year
    const yearDiff = calendarBase.getFullYear() - startDate.getFullYear();
    const monthDiff = calendarBase.getMonth() - startDate.getMonth();
    constructionOffset = Math.max(0, yearDiff * 12 + monthDiff);
  }
  
  const effectiveConstructionEnd = constructionMonths + constructionOffset;
  // Horizonte mínimo do fluxo: garante meses suficientes para o corretor lançar
  // parcelas de entrada mesmo em obras curtas. Substituiu o campo configurável
  // "Prazo de parcelas Pró-soluto", removido dos Parâmetros — a entrada é toda
  // manual agora, então não há mais um prazo definido de antemão para basear o
  // horizonte; 60 meses cobre o histórico de uso (config anterior ia até 52).
  //
  // `mesesMinimos` estende o fluxo quando uma parcela de entrada é lançada além
  // dele. O limite de parcelas do empreendimento vale só para a coluna Entrada; o
  // tamanho do fluxo (taxa de obra, prestação) não depende dele, apenas cresce o
  // necessário para ter onde lançar a parcela.
  const HORIZONTE_MINIMO_MESES = 60;
  const totalMonths = Math.max(HORIZONTE_MINIMO_MESES, effectiveConstructionEnd + 12, mesesMinimos);

  // --- FASE 1: calendário e evolução de obra de cada mês ---
  //
  // A taxa de obra NÃO é calculada aqui, e essa ordem é deliberada: ela agora
  // depende de saber em que mês a prestação começa (fase 2), porque vai até o
  // mês anterior a ele. Calcular a taxa antes obrigaria a percorrer o fluxo duas
  // vezes ou a duplicar a regra.
  const monthData: { date: Date; monthIndex: number; evolutionPercentage: number; constructionFee: number; isDecember: boolean }[] = [];

  for (let month = 1; month <= totalMonths; month++) {
    // month - 1 porque o mês 1 do fluxo É o mês da data de simulação — que já é
    // o primeiro dia do mês seguinte ao de hoje (getFirstDayNextMonth). Antes
    // era `+ month`, que só acertava porque a data chegava deslocada um mês para
    // trás pelo fuso; o resultado é o mesmo, agora sem depender disso.
    const targetMonth = startDate.getMonth() + (month - 1);
    const targetYear = startDate.getFullYear() + Math.floor(targetMonth / 12);
    const targetMonthIndex = ((targetMonth % 12) + 12) % 12;
    const currentDate = buildPaymentDate(targetYear, targetMonthIndex, payment_day);
    const monthIndex = empreendimento
      ? getMonthIndexFromDate(empreendimento, currentDate)
      : month - 1;
    const evolutionPercentage = getMonthlyEvolutionPercentage(empreendimento, monthIndex);

    monthData.push({
      date: currentDate,
      monthIndex,
      evolutionPercentage,
      constructionFee: 0, // preenchido na fase 3
      isDecember: currentDate.getMonth() === 11, // December = month index 11
    });
  }

  // --- PHASE 2: Meses com prestação de financiamento ---
  //
  // Regra: a prestação começa UM MÊS APÓS o último mês que consta 100% na
  // evolução de obra cadastrada do empreendimento. A partir daí acompanha o
  // cliente até o fim do fluxo — é dívida de longo prazo com o banco, não um
  // encargo temporário.
  //
  // O "consta" é literal e importa: getMonthlyEvolutionPercentage repete o
  // último percentual cadastrado para todo mês além do cronograma. Se olhássemos
  // o valor devolvido por ela, o último mês a 100% seria sempre o último mês do
  // fluxo, e a prestação nunca começaria. Por isso a varredura se limita aos
  // meses cujo índice cai dentro do array cadastrado em evolucao_obra.
  const ultimoIndiceCadastrado = (empreendimento?.monthlyEvolutionPercentages.length ?? 0) - 1;

  let ultimoMesDeObra = -1;
  let ultimoMesCadastrado = -1;
  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];
    if (md.monthIndex < 0 || md.monthIndex > ultimoIndiceCadastrado) continue;
    ultimoMesCadastrado = month;
    if (md.evolutionPercentage === 100) ultimoMesDeObra = month;
  }

  let financingStartMonth = -1;
  if (summary.firstInstallment > 0) {
    if (ultimoMesDeObra > 0) {
      financingStartMonth = ultimoMesDeObra + 1;
    } else if (ultimoMesCadastrado > 0) {
      // Cronograma que termina sem nenhum mês a 100% (ex.: cadastro incompleto,
      // parando em 99%). A obra acabou de qualquer forma no fim do cronograma;
      // começar ali é melhor do que nunca cobrar a prestação e subestimar o
      // comprometimento de renda do cliente.
      financingStartMonth = ultimoMesCadastrado + 1;
    }
  }

  const isFinancingMonth = (month: number) =>
    financingStartMonth > 0 && month >= financingStartMonth;

  // --- FASE 3: taxa de obra, até o mês anterior à primeira prestação ---
  //
  // Antes a taxa parava assim que a evolução batia 100%. Como as curvas
  // cadastradas terminam com vários meses a 100% (cinco, no LIV Primavera e no
  // Seleto Primavera) e a prestação só começa depois do ÚLTIMO deles, esses
  // meses ficavam sem cobrança nenhuma — um buraco de cinco meses no fluxo
  // entregue ao cliente.
  //
  // O juro de obra é pago enquanto o banco carrega o financiamento na fase de
  // construção: ele não para porque a obra bateu 100%, para quando a amortização
  // começa. Daí o corte ser o mês do financiamento, e não o percentual.
  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];

    const jaComecouACobrar = month >= construction_start_month;
    const aindaNaoTemPrestacao = !isFinancingMonth(month);
    const obraTemAndamento = md.evolutionPercentage > 0;

    if (jaComecouACobrar && aindaNaoTemPrestacao && obraTemAndamento && summary.firstInstallment > 0) {
      md.constructionFee = summary.firstInstallment * (md.evolutionPercentage / 100) + 50;
    }
  }

  // --- Distribuição do pró-soluto: manual ---
  // A distribuição automática mês a mês foi removida a pedido do setor comercial:
  // quem monta o parcelamento da entrada é o corretor, caso a caso.
  //
  // Este gerador segue responsável apenas pelos encargos que o sistema calcula
  // sozinho — taxa de obra durante a construção e prestação de financiamento
  // depois dela — e devolve a coluna de pró-soluto zerada, para ser preenchida no
  // editor manual da etapa Cálculos.
  //
  // O valor TOTAL a distribuir continua vindo de summary.proSolutoReal: é ele que
  // valida se o fluxo digitado fechou (balanceSummary em useManualFlowEditor).
  const balloonPayments: BalloonPayment[] = [];

  // --- Geração do fluxo ---
  const flow: ProSolutoFlowRow[] = [];

  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];
    const isHighEvolutionPhase = md.evolutionPercentage > 100;

    // A prestação começa na conclusão da obra e segue até o fim do fluxo. Taxa de
    // obra e prestação nunca coexistem: a taxa só é cobrada com evolução entre
    // 0% e 100%, e a prestação só a partir dos 100%.
    const isFinancingInstallmentMonth = isFinancingMonth(month);
    const financingInstallment = isFinancingInstallmentMonth ? (summary.firstInstallment || 0) : 0;
    const isConstructionFeeOverLimit = !isHighEvolutionPhase && md.constructionFee > monthlyIncomeCeiling;

    // Pró-soluto nasce zerado — preenchido manualmente pelo corretor.
    const proSolutoPayment = 0;

    const total = md.constructionFee + financingInstallment;
    const actualCommitment = totalFamilyIncome > 0
      ? (total / totalFamilyIncome) * 100
      : 0;

    let notes = '';
    if (month === 1) notes = 'Início da simulação';
    if (isHighEvolutionPhase) notes = 'Evolução acima de 100%';

    // O Habite-se marca o mês em que a prestação assume, não o primeiro mês a
    // 100% da curva. As curvas cadastradas ficam vários meses em 100% antes
    // disso — cinco, nos empreendimentos em produção —, então rotular o primeiro
    // deles apontava a entrega para meses antes de ela valer no fluxo.
    if (isFinancingInstallmentMonth) {
      notes = month === financingStartMonth
        ? 'Previsão de Habite-se'
        : 'Prestação de financiamento';
    }

    if (md.evolutionPercentage >= 100 && !isHighEvolutionPhase && !isFinancingInstallmentMonth) {
      // "Obra concluída" sozinho deixaria o cliente sem entender por que ainda
      // há cobrança no mês: a taxa de obra segue até a prestação assumir.
      notes = notes || (md.constructionFee > 0
        ? 'Obra concluída — taxa até o financiamento'
        : 'Obra concluída');
    }
    if (isConstructionFeeOverLimit) notes = 'ALERTA: Taxa de obra > capacidade';

    flow.push({
      month,
      date: md.date.toISOString().split('T')[0],
      evolutionPercentage: md.evolutionPercentage,
      proSolutoPayment,
      constructionFee: md.constructionFee,
      total,
      incomeCommitmentPercentage: actualCommitment,
      isConstructionFeeOverLimit,
      notes,
      isHighEvolutionPhase,
      isFinancingInstallmentMonth,
      financingInstallment,
    });
  }

  // Nada foi distribuído automaticamente: todo o pró-soluto está em aberto até o
  // corretor preencher o fluxo. Por isso não há "monthsToPayOff" aqui — este
  // gerador roda antes de qualquer entrada ser lançada, então não tem como saber
  // em quantos meses a entrada será quitada. Quem sabe é resumoEntrada(), depois
  // que o corretor preenche o fluxo.
  return {
    flow,
    totalPaid: 0,
    residualBalance: summary.proSolutoReal,
    hasResidualBalance: summary.proSolutoReal > 0,
    monthlyIncomeCeiling,
    commitmentPercentage,
    balloonPayments,
    hasBalloonPayments: false,
  };
}
