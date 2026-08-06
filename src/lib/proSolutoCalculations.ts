import type { ApprovalLetter, SimulationParams, Property, Client } from '@/types/proposal';
import { 
  getEmpreendimentoById, 
  calculateMonthlyConstructionFee,
  getMonthlyEvolutionPercentage,
  getMonthIndexFromDate,
  type EmpreendimentoData,
} from '@/data/empreendimentos';
import { buildPaymentDate } from '@/lib/calculations';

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
  proSolutoReal: number; // Pró-Soluto Real = (Venda - Financiamento - Desconto - Entrada/Ato) + Documentação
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
  monthsToPayOff: number;
  balloonPayments: BalloonPayment[];
  hasBalloonPayments: boolean;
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
  const entryAto = simulationParams.entry_ato || 0;
  const firstInstallment = approvalLetter.first_installment || 0;
  
  let totalDiscount = simulationParams.discount || 0;
  
  const documentationCost = simulationParams.has_documentation 
    ? appraisalValue * 0.05 
    : 0;
  
  // Valor Final de Venda = Venda - Desconto (documentação NÃO é somada)
  const valorFinalVenda = Math.max(0, saleValue - totalDiscount);
  
  // Pró-Soluto Real: valor a ser parcelado no fluxo
  // = (Venda - Financiamento - Subsídio - FGTS - Desconto - Entrada/Ato) + Documentação
  const subtotal = saleValue - financedValue - subsidy - fgts - totalDiscount - entryAto;
  const proSolutoReal = Math.max(0, subtotal) + documentationCost;
  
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
  empreendimentoOverride?: EmpreendimentoData
): IncomeBasedFlowResult {
  const { entry_term_months, simulation_start_date, has_guarantor, payment_day = 15, financing_interest_rate = 9 } = simulationParams;
  // Taxa de Obra always starts 60 days (2 months) after simulation date
  const construction_start_month = 2;
  
  const startDate = new Date(simulation_start_date);
  const empreendimento = empreendimentoOverride || getEmpreendimentoById(property.empreendimento_id || '');
  const constructionMonths = empreendimento?.constructionMonths || simulationParams.construction_months;
  
  const monthlyInterestRate = (financing_interest_rate / 100) / 12;
  const SAFETY_BUFFER = 1.05;
  
  const commitmentPercentage = getCommitmentPercentage(has_guarantor);
  const monthlyIncomeCeiling = calculateMonthlyIncomeCeiling(totalFamilyIncome, has_guarantor);
  
  // Calculate the offset between simulation start and empreendimento calendar start
  // The evolution array starts from January of the start_date's year
  let constructionOffset = 0;
  if (empreendimento?.startDate) {
    const empStartYear = new Date(empreendimento.startDate).getFullYear();
    const calendarBase = new Date(empStartYear, 0, 1); // January 1st of that year
    const yearDiff = calendarBase.getFullYear() - startDate.getFullYear();
    const monthDiff = calendarBase.getMonth() - startDate.getMonth();
    constructionOffset = Math.max(0, yearDiff * 12 + monthDiff);
  }
  
  const effectiveConstructionEnd = constructionMonths + constructionOffset;
  // Include extra months after construction for financing installments
  const totalMonths = Math.max(entry_term_months, effectiveConstructionEnd + 12);
  const MINIMUM_PRO_SOLUTO = 100;

  // --- PHASE 1: Pre-calculate all construction fees ---
  const monthData: { date: Date; monthIndex: number; evolutionPercentage: number; constructionFee: number; isWithinEntryTerm: boolean; isDecember: boolean }[] = [];

  for (let month = 1; month <= totalMonths; month++) {
    const targetMonth = startDate.getMonth() + month; // +1: primeira parcela = 1 mês após a simulação
    const targetYear = startDate.getFullYear() + Math.floor(targetMonth / 12);
    const targetMonthIndex = ((targetMonth % 12) + 12) % 12;
    const currentDate = buildPaymentDate(targetYear, targetMonthIndex, payment_day);
    const isWithinEntryTerm = month <= entry_term_months;
    const monthIndex = empreendimento
      ? getMonthIndexFromDate(empreendimento, currentDate)
      : month - 1;
    const evolutionPercentage = getMonthlyEvolutionPercentage(empreendimento, monthIndex);

    let constructionFee = 0;
    const isWithinConstructionPeriod = month >= construction_start_month;
    if (isWithinConstructionPeriod && evolutionPercentage > 0 && evolutionPercentage !== 100 && summary.firstInstallment > 0) {
      constructionFee = summary.firstInstallment * (evolutionPercentage / 100) + 50;
    }

    monthData.push({
      date: currentDate,
      monthIndex,
      evolutionPercentage,
      constructionFee,
      isWithinEntryTerm,
      isDecember: currentDate.getMonth() === 11, // December = month index 11
    });
  }

  // --- PHASE 2: Meses com prestação de financiamento ---
  // A prestação começa quando a obra conclui (evolução = 100%) e acompanha o cliente
  // até o fim do fluxo: é uma dívida de longo prazo com o banco, não um encargo
  // temporário. Antes o cálculo interrompia a prestação após alguns meses, o que
  // subestimava o comprometimento de renda e liberava capacidade inexistente para o
  // pró-soluto — daí as parcelas voltarem a subir depois da entrega.
  let lastHighEvolutionMonth = -1;
  let firstCompletionMonth = -1;
  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];
    if (md.evolutionPercentage > 100) lastHighEvolutionMonth = month;
    if (md.evolutionPercentage === 100 && firstCompletionMonth === -1) firstCompletionMonth = month;
  }

  let financingStartMonth = -1;
  if (summary.firstInstallment > 0) {
    if (lastHighEvolutionMonth > 0) {
      financingStartMonth = lastHighEvolutionMonth + 1;
    } else if (firstCompletionMonth > 0) {
      financingStartMonth = firstCompletionMonth;
    }
  }

  const isFinancingMonth = (month: number) =>
    financingStartMonth > 0 && month >= financingStartMonth;

  // --- PHASE 3: Envelope decrescente de capacidade ---
  // A capacidade livre de cada mês é o teto de renda menos o encargo fixo daquele mês
  // (taxa de obra durante a construção, prestação do financiamento depois dela).
  // Sobre essas capacidades aplica-se um mínimo corrente: uma vez que a capacidade
  // cai, ela não volta a subir. Isso produz uma curva de pró-soluto sempre
  // decrescente e garante que o cliente nunca pague menos durante a obra do que
  // pagará com a obra entregue.
  const entryTermData = monthData.slice(0, entry_term_months);

  const envelope: number[] = [];
  let runningCap = Number.POSITIVE_INFINITY;
  for (let i = 0; i < entry_term_months; i++) {
    const md = entryTermData[i];
    const fixedCost = isFinancingMonth(i + 1) ? summary.firstInstallment : md.constructionFee;
    const capacity = Math.max(0, monthlyIncomeCeiling - fixedCost);
    runningCap = Math.min(runningCap, capacity);
    envelope.push(runningCap);
  }

  const envelopeTotal = envelope.reduce((s, v) => s + v, 0);

  // --- PHASE 4: Reforços de dezembro (13º) ---
  // Só entram quando o envelope não comporta todo o pró-soluto dentro do prazo.
  const balloonPayments: BalloonPayment[] = [];
  let proSolutoForRegular = summary.proSolutoReal;

  if (envelopeTotal < summary.proSolutoReal - 0.01) {
    const deficit = summary.proSolutoReal - envelopeTotal;
    const decemberMonths = entryTermData
      .map((md, i) => ({ month: i + 1, date: md.date, isDecember: md.isDecember }))
      .filter(m => m.isDecember);

    if (decemberMonths.length > 0) {
      const balloonAmount = deficit / decemberMonths.length;
      for (const dec of decemberMonths) {
        balloonPayments.push({
          month: dec.month,
          date: dec.date.toISOString().split('T')[0],
          amount: balloonAmount,
          label: `Reforço de Dezembro (13º)`,
        });
      }
    } else {
      // Sem dezembros no prazo: reforços semestrais
      const balloonInterval = 6;
      const numberOfBalloons = Math.max(1, Math.floor(entry_term_months / balloonInterval));
      const balloonAmount = deficit / numberOfBalloons;
      for (let b = 0; b < numberOfBalloons; b++) {
        const balloonMonth = (b + 1) * balloonInterval;
        if (balloonMonth <= entry_term_months) {
          const md = monthData[balloonMonth - 1];
          balloonPayments.push({
            month: balloonMonth,
            date: md.date.toISOString().split('T')[0],
            amount: balloonAmount,
            label: `Parcela Intermediária ${b + 1}`,
          });
        }
      }
    }

    const totalBalloon = balloonPayments.reduce((s, b) => s + b.amount, 0);
    proSolutoForRegular = Math.max(0, summary.proSolutoReal - totalBalloon);
  }

  // --- PHASE 5: Distribuição sobre o envelope ---
  // Escalar o envelope por um fator único preserva o formato decrescente.
  const envelopeFactor = envelopeTotal > 0
    ? Math.min(1, proSolutoForRegular / envelopeTotal)
    : 0;

  let scaledPayments = envelope.map(v => v * envelopeFactor);

  // Piso mínimo por mês. Aplicar um piso uniforme preserva a ordem não-crescente
  // (se a >= b, então max(a, piso) >= max(b, piso)), mantendo o fluxo contínuo.
  scaledPayments = scaledPayments.map(v => Math.max(v, MINIMUM_PRO_SOLUTO));

  // O piso pode elevar a soma acima do devido. O excedente é retirado
  // proporcionalmente da folga acima do piso — transformação afim que também
  // preserva a ordem não-crescente.
  const scaledTotal = scaledPayments.reduce((s, v) => s + v, 0);
  const excess = scaledTotal - proSolutoForRegular;
  if (excess > 0.01) {
    const reducible = scaledPayments.reduce((s, v) => s + Math.max(0, v - MINIMUM_PRO_SOLUTO), 0);
    if (reducible > 0.01) {
      const k = Math.max(0, 1 - excess / reducible);
      scaledPayments = scaledPayments.map(
        v => MINIMUM_PRO_SOLUTO + Math.max(0, v - MINIMUM_PRO_SOLUTO) * k
      );
    }
  }

  // --- Generate flow ---
  const flow: ProSolutoFlowRow[] = [];
  let remainingProSoluto = proSolutoForRegular;
  let totalPaid = 0;
  let monthsToPayOff = 0;

  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];
    const isHighEvolutionPhase = md.evolutionPercentage > 100;

    // A prestação começa na conclusão da obra e segue até o fim do fluxo.
    const isFinancingInstallmentMonth = isFinancingMonth(month);
    const financingInstallment = isFinancingInstallmentMonth ? (summary.firstInstallment || 0) : 0;
    const isConstructionFeeOverLimit = !isHighEvolutionPhase && md.constructionFee > monthlyIncomeCeiling;

    let proSolutoPayment = 0;
    if (md.isWithinEntryTerm && remainingProSoluto > 0) {
      proSolutoPayment = Math.min(scaledPayments[month - 1] || 0, remainingProSoluto);
      
      // Piso mínimo garantido — mantém as parcelas contínuas mesmo nos meses em que a
      // taxa de obra sozinha já ultrapassa o teto de renda (esses meses ficam sinalizados
      // em vermelho na etapa de Cálculos).
      if (proSolutoPayment < MINIMUM_PRO_SOLUTO && remainingProSoluto >= MINIMUM_PRO_SOLUTO) {
        proSolutoPayment = Math.min(MINIMUM_PRO_SOLUTO, remainingProSoluto);
      }
      
      // Last month adjustment
      if (month === entry_term_months && remainingProSoluto > 0) {
        proSolutoPayment = remainingProSoluto;
      }
      
      remainingProSoluto -= proSolutoPayment;
      totalPaid += proSolutoPayment;

      if (remainingProSoluto <= 0.01 && monthsToPayOff === 0) {
        monthsToPayOff = month;
        remainingProSoluto = 0;
      }
    }

    // Add balloon payment if this month has one
    const balloon = balloonPayments.find(b => b.month === month);
    if (balloon) {
      totalPaid += balloon.amount;
    }

    const total = proSolutoPayment + md.constructionFee + (balloon?.amount || 0) + financingInstallment;
    const actualCommitment = totalFamilyIncome > 0
      ? (total / totalFamilyIncome) * 100
      : 0;

    // Notes
    let notes = '';
    if (month === 1) notes = 'Início da simulação';
    if (isHighEvolutionPhase) notes = 'Evolução acima de 100%';
    if (isFinancingInstallmentMonth) notes = 'Prestação de financiamento';
    if (md.evolutionPercentage >= 100 && !isHighEvolutionPhase && !isFinancingInstallmentMonth && month > 1) {
      const prevEvolution = getMonthlyEvolutionPercentage(empreendimento, md.monthIndex - 1);
      if (prevEvolution < 100) notes = 'Previsão de Habite-se';
    }
    if (md.evolutionPercentage >= 100 && !isHighEvolutionPhase && !isFinancingInstallmentMonth) notes = notes || 'Obra concluída';
    if (isConstructionFeeOverLimit) notes = 'ALERTA: Taxa de obra > capacidade';
    if (balloon) notes = balloon.label;
    if (remainingProSoluto <= 0 && proSolutoPayment > 0) notes = 'Última parcela Pró-Soluto';
    if (month === entry_term_months && remainingProSoluto > 0) notes = 'Prazo encerrado com saldo';

    flow.push({
      month,
      date: md.date.toISOString().split('T')[0],
      evolutionPercentage: md.evolutionPercentage,
      proSolutoPayment: proSolutoPayment + (balloon?.amount || 0),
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

  const residualBalance = Math.max(0, remainingProSoluto);

  return {
    flow,
    totalPaid,
    residualBalance,
    hasResidualBalance: residualBalance > 0,
    monthlyIncomeCeiling,
    commitmentPercentage,
    monthsToPayOff: monthsToPayOff || entry_term_months,
    balloonPayments,
    hasBalloonPayments: balloonPayments.length > 0,
  };
}

/**
 * Legacy function for backwards compatibility
 * Use generateIncomeBasedProSolutoFlow for new implementations
 */
export function generateProSolutoFlow(
  summary: ProSolutoSummary,
  simulationParams: SimulationParams
): ProSolutoFlowRow[] {
  const { entry_term_months, construction_months, construction_rate, simulation_start_date } = simulationParams;
  
  const startDate = new Date(simulation_start_date);
  const totalMonths = Math.max(entry_term_months, construction_months + 6);
  
  // Distribute Pró-Soluto equally across entry term months
  const monthlyProSoluto = entry_term_months > 0 
    ? summary.proSolutoTotal / entry_term_months 
    : 0;
  
  const flow: ProSolutoFlowRow[] = [];
  
  const paymentDay = simulationParams.payment_day || 15;
  for (let month = 1; month <= totalMonths; month++) {
    const currentDate = new Date(startDate.getFullYear(), startDate.getMonth() + month, paymentDay); // +1: primeira parcela = 1 mês após a simulação
    
    const isWithinEntryTerm = month <= entry_term_months;
    const isConstructionPeriod = month <= construction_months;
    
    const proSolutoPayment = isWithinEntryTerm ? monthlyProSoluto : 0;
    
    let constructionFee = 0;
    if (isConstructionPeriod && summary.financedValue > 0) {
      const progressPercentage = (month / construction_months) * 100;
      const releasedAmount = (summary.financedValue * progressPercentage) / 100;
      constructionFee = releasedAmount * construction_rate;
    }
    
    const total = proSolutoPayment + constructionFee;
    const evolutionPercentage = isConstructionPeriod ? (month / construction_months) * 100 : 100;
    
    let notes = '';
    if (month === 1) notes = '1ª parcela';
    if (month === construction_months) notes = 'Previsão de Habite-se';
    if (month === construction_months + 1) notes = 'Taxa de obra encerrada';
    if (month === entry_term_months) notes = 'Última parcela Pró-Soluto';
    
    flow.push({
      month,
      date: currentDate.toISOString().split('T')[0],
      evolutionPercentage,
      proSolutoPayment,
      constructionFee,
      total,
      incomeCommitmentPercentage: 0,
      isConstructionFeeOverLimit: false,
      notes,
    });
  }
  
  return flow;
}
