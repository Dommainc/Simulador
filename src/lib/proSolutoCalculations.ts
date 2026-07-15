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

  // --- PHASE 2: Staircase distribution ---
  // Automatically determine construction fee thresholds for 3 tiers
  const entryTermData = monthData.slice(0, entry_term_months);
  const feesInEntryTerm = entryTermData.map(m => m.constructionFee).filter(f => f > 0);
  
  let tierThresholdLow = 0;
  let tierThresholdHigh = 0;
  
  if (feesInEntryTerm.length > 0) {
    const maxFee = Math.max(...feesInEntryTerm);
    // Tier boundaries: ~33% and ~66% of max construction fee
    tierThresholdLow = maxFee * 0.33;
    tierThresholdHigh = maxFee * 0.66;
  }

  // Assign tier for each month within entry term
  // Tier 1 (high pro-soluto): construction fee <= low threshold
  // Tier 2 (medium pro-soluto): construction fee between low and high threshold
  // Tier 3 (low pro-soluto): construction fee > high threshold
  // Post-construction: pro-soluto can go up to ceiling
  
  // Calculate base pro-soluto levels for each tier
  // The idea: each tier has a fixed pro-soluto value, chosen so total stays within ceiling
  // and total pro-soluto across all months = proSolutoReal
  
  // Count months in each tier (within entry term)
  let tier1Months = 0;
  let tier2Months = 0;
  let tier3Months = 0;
  let postConstructionMonths = 0; // months within entry term where construction is done
  
  const monthTiers: number[] = []; // 1, 2, 3, or 4 (post-construction)
  
  for (let i = 0; i < entry_term_months; i++) {
    const md = entryTermData[i];
    const isPostConstruction = md.evolutionPercentage >= 100;
    
    if (isPostConstruction) {
      monthTiers.push(4);
      postConstructionMonths++;
    } else if (md.constructionFee <= tierThresholdLow) {
      monthTiers.push(1);
      tier1Months++;
    } else if (md.constructionFee <= tierThresholdHigh) {
      monthTiers.push(2);
      tier2Months++;
    } else {
      monthTiers.push(3);
      tier3Months++;
    }
  }

  // Determine pro-soluto levels for each tier
  // Ratios: Tier1 gets ~1.0x, Tier2 gets ~0.7x, Tier3 gets ~0.5x, PostConstruction gets ceiling fill
  const TIER_RATIOS = [1.0, 0.7, 0.5];
  
  // Weighted month count
  const weightedMonths = 
    tier1Months * TIER_RATIOS[0] + 
    tier2Months * TIER_RATIOS[1] + 
    tier3Months * TIER_RATIOS[2] + 
    postConstructionMonths * 1.0; // post-construction can take full load
  
  // Base unit value (before ceiling constraints)
  const baseUnit = weightedMonths > 0 ? summary.proSolutoReal / weightedMonths : 0;
  
  // Calculate initial tier values
  let tier1Value = baseUnit * TIER_RATIOS[0];
  let tier2Value = baseUnit * TIER_RATIOS[1];
  let tier3Value = baseUnit * TIER_RATIOS[2];
  let postConstructionValue = baseUnit; // initially same as tier1
  
  // Apply ceiling constraints per tier
  // For each tier, max pro-soluto = ceiling - typical construction fee in that tier
  const avgFeeTier1 = tier1Months > 0
    ? entryTermData.filter((_, i) => monthTiers[i] === 1).reduce((s, m) => s + m.constructionFee, 0) / tier1Months
    : 0;
  const avgFeeTier2 = tier2Months > 0
    ? entryTermData.filter((_, i) => monthTiers[i] === 2).reduce((s, m) => s + m.constructionFee, 0) / tier2Months
    : 0;
  const avgFeeTier3 = tier3Months > 0
    ? entryTermData.filter((_, i) => monthTiers[i] === 3).reduce((s, m) => s + m.constructionFee, 0) / tier3Months
    : 0;
  
  tier1Value = Math.min(tier1Value, Math.max(MINIMUM_PRO_SOLUTO, monthlyIncomeCeiling - avgFeeTier1));
  tier2Value = Math.min(tier2Value, Math.max(MINIMUM_PRO_SOLUTO, monthlyIncomeCeiling - avgFeeTier2));
  tier3Value = Math.min(tier3Value, Math.max(MINIMUM_PRO_SOLUTO, monthlyIncomeCeiling - avgFeeTier3));
  postConstructionValue = Math.min(postConstructionValue, monthlyIncomeCeiling); // no construction fee post-obra
  
  // Ensure descending order: tier1 >= tier2 >= tier3
  tier2Value = Math.min(tier2Value, tier1Value);
  tier3Value = Math.min(tier3Value, tier2Value);

  // --- PHASE 3: Build regular payments and identify December balloon months ---
  let regularPayments: number[] = [];
  let totalRegularCapacity = 0;
  
  for (let i = 0; i < entry_term_months; i++) {
    const md = entryTermData[i];
    const tier = monthTiers[i];
    const maxAllowed = Math.max(0, monthlyIncomeCeiling - md.constructionFee);
    
    let payment: number;
    if (tier === 1) payment = Math.min(tier1Value, maxAllowed);
    else if (tier === 2) payment = Math.min(tier2Value, maxAllowed);
    else if (tier === 3) payment = Math.min(tier3Value, maxAllowed);
    else payment = Math.min(postConstructionValue, maxAllowed); // tier 4 post-construction

    // Piso mínimo garantido: todo mês dentro do prazo recebe ao menos o mínimo, mesmo
    // que a taxa de obra já consuma todo o teto de renda. Sem isso a parcela zerava e o
    // pró-soluto ficava interrompido, voltando meses depois.
    if (payment < MINIMUM_PRO_SOLUTO) {
      payment = MINIMUM_PRO_SOLUTO;
    }
    
    regularPayments.push(payment);
    totalRegularCapacity += payment;
  }

  // --- PHASE 4: December balloon payments ---
  const balloonPayments: BalloonPayment[] = [];
  let proSolutoForRegular = summary.proSolutoReal;
  
  if (totalRegularCapacity < summary.proSolutoReal) {
    // First try redistribution to months with spare capacity
    let deficit = summary.proSolutoReal - totalRegularCapacity;
    for (let i = 0; i < entry_term_months && deficit > 0.01; i++) {
      const md = entryTermData[i];
      const maxAllowed = Math.max(0, monthlyIncomeCeiling - md.constructionFee);
      const spare = maxAllowed - regularPayments[i];
      if (spare > 0) {
        const extra = Math.min(spare, deficit);
        regularPayments[i] += extra;
        totalRegularCapacity += extra;
        deficit -= extra;
      }
    }

    // If still short, create balloon payments in December months (13th salary)
    if (deficit > 0.01) {
      const decemberMonths = entryTermData
        .map((md, i) => ({ index: i, month: i + 1, date: md.date, isDecember: md.isDecember }))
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
        // Fallback: semi-annual if no December months exist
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
      proSolutoForRegular = summary.proSolutoReal - totalBalloon;
    } else {
      proSolutoForRegular = summary.proSolutoReal;
    }
  }

  // --- PHASE 5: Scale regular payments to match proSolutoForRegular exactly ---
  const scaleFactor = totalRegularCapacity > 0 ? proSolutoForRegular / totalRegularCapacity : 0;
  const scaledPayments = regularPayments.map(p => p * scaleFactor);

  // --- PHASE 6: Pre-scan to find the LAST month with evolution > 100% ---
  // AND the FIRST month where evolution reaches exactly 100% (obra concluída).
  // Financing only starts AFTER construction completes:
  //   - If there are >100% phases: after the last >100% month when it returns to 100%
  //   - If there are NO >100% phases: at the first month where evolution = 100%
  let lastHighEvolutionMonth = -1;
  let firstCompletionMonth = -1;
  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];
    if (md.evolutionPercentage > 100) {
      lastHighEvolutionMonth = month;
    }
    if (md.evolutionPercentage === 100 && firstCompletionMonth === -1) {
      firstCompletionMonth = month;
    }
  }

  // Pre-compute the exact number of financing months from the configured evolution array.
  // This is the count of consecutive 100% entries directly after the last >100% entry.
  // This prevents the system from marking months beyond the configured period as financing months.
  let configuredFinancingMonths = 0;
  if (empreendimento && empreendimento.monthlyEvolutionPercentages.length > 0) {
    const arr = empreendimento.monthlyEvolutionPercentages;
    // Find the last index with value > 100
    let lastHighIdx = -1;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] > 100) lastHighIdx = i;
    }

    if (lastHighIdx >= 0) {
      // Count consecutive 100% months immediately after the last >100% entry
      for (let i = lastHighIdx + 1; i < arr.length; i++) {
        if (arr[i] === 100) {
          configuredFinancingMonths++;
        } else {
          break;
        }
      }
    } else {
      // No >100% phase — count consecutive 100% months from the first 100% entry
      let counting = false;
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] === 100) {
          counting = true;
          configuredFinancingMonths++;
        } else if (counting) {
          break;
        }
      }
    }
  }

  // --- Generate flow ---
  const flow: ProSolutoFlowRow[] = [];
  let remainingProSoluto = proSolutoForRegular;
  let totalPaid = 0;
  let monthsToPayOff = 0;
  let financingMonthsUsed = 0;

  for (let month = 1; month <= totalMonths; month++) {
    const md = monthData[month - 1];
    const isHighEvolutionPhase = md.evolutionPercentage > 100;

    // Financing installment logic:
    // Case 1: Has >100% phases → starts after last >100% month when back to 100%
    // Case 2: No >100% phases → starts at first month with 100% evolution
    // In both cases, only mark exactly configuredFinancingMonths months as financing.
    let isFinancingInstallmentMonth = false;
    if (md.evolutionPercentage === 100 && summary.firstInstallment > 0) {
      const withinLimit = !empreendimento || configuredFinancingMonths === 0 || financingMonthsUsed < configuredFinancingMonths;

      if (withinLimit) {
        if (lastHighEvolutionMonth > 0) {
          // Case 1: after last high evolution peak
          isFinancingInstallmentMonth = month > lastHighEvolutionMonth;
        } else if (firstCompletionMonth > 0) {
          // Case 2: no >100% phases, start at first 100%
          isFinancingInstallmentMonth = month >= firstCompletionMonth;
        }
      }
    }
    if (isFinancingInstallmentMonth) {
      financingMonthsUsed++;
    }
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
