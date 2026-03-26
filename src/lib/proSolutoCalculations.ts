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
  const { entry_term_months, simulation_start_date, has_guarantor, payment_day = 15 } = simulationParams;
  
  const startDate = new Date(simulation_start_date);
  const empreendimento = empreendimentoOverride || getEmpreendimentoById(property.empreendimento_id || '');
  const constructionMonths = empreendimento?.constructionMonths || simulationParams.construction_months;
  
  const commitmentPercentage = getCommitmentPercentage(has_guarantor);
  const monthlyIncomeCeiling = calculateMonthlyIncomeCeiling(totalFamilyIncome, has_guarantor);
  
  // primeira_prestacao from the approval letter
  const primeiraPrestacao = summary.firstInstallment || 0;
  
  // Cover at least the construction schedule and the entry term
  const totalMonths = Math.max(entry_term_months, constructionMonths + 6);

  const flow: ProSolutoFlowRow[] = [];
  let saldoProSolutoRestante = summary.proSolutoReal;
  let totalPaid = 0;
  let monthsToPayOff = 0;

  for (let month = 1; month <= totalMonths; month++) {
    const targetMonth = startDate.getMonth() + month - 1;
    const targetYear = startDate.getFullYear() + Math.floor(targetMonth / 12);
    const targetMonthIndex = ((targetMonth % 12) + 12) % 12;
    const currentDate = buildPaymentDate(targetYear, targetMonthIndex, payment_day);
    
    const isWithinEntryTerm = month <= entry_term_months;

    // --- Passo 1: Taxa de Obra Estimada ---
    const monthIndex = empreendimento
      ? getMonthIndexFromDate(empreendimento, currentDate)
      : month - 1;
    const evolutionPercentage = getMonthlyEvolutionPercentage(empreendimento, monthIndex);
    // percentual_obra is the cumulative evolution (0–100) expressed as decimal
    const percentualObra = evolutionPercentage / 100;
    const taxaObraMes = percentualObra * primeiraPrestacao;

    // --- Passo 4: Parcela Pró-Soluto ---
    let parcelaProSoluto = 0;
    if (isWithinEntryTerm && saldoProSolutoRestante > 0) {
      const capacidadeMaxima = monthlyIncomeCeiling;
      const parcelaIdeal = capacidadeMaxima - taxaObraMes;
      parcelaProSoluto = Math.max(0, parcelaIdeal);
      // Cannot exceed remaining balance
      parcelaProSoluto = Math.min(parcelaProSoluto, saldoProSolutoRestante);
      
      saldoProSolutoRestante -= parcelaProSoluto;
      totalPaid += parcelaProSoluto;

      if (saldoProSolutoRestante <= 0.01 && monthsToPayOff === 0) {
        monthsToPayOff = month;
        saldoProSolutoRestante = 0;
      }
    }

    // --- Passo 5: Comprometimento real ---
    const total = parcelaProSoluto + taxaObraMes;
    const comprometimento = totalFamilyIncome > 0
      ? (total / totalFamilyIncome) * 100
      : 0;

    const isConstructionFeeOverLimit = taxaObraMes > monthlyIncomeCeiling;

    // Notes
    let notes = '';
    if (month === 1) notes = 'Início da simulação';
    if (evolutionPercentage >= 100 && month > 1) {
      const prevEvolution = getMonthlyEvolutionPercentage(empreendimento, monthIndex - 1);
      if (prevEvolution < 100) notes = 'Previsão de Habite-se';
    }
    if (evolutionPercentage >= 100) notes = notes || 'Obra concluída';
    if (isConstructionFeeOverLimit) notes = 'ALERTA: Taxa de obra > capacidade';
    if (saldoProSolutoRestante <= 0 && parcelaProSoluto > 0) notes = 'Última parcela Pró-Soluto';
    if (month === entry_term_months && saldoProSolutoRestante > 0) notes = 'Prazo encerrado com saldo';

    flow.push({
      month,
      date: currentDate.toISOString().split('T')[0],
      evolutionPercentage,
      proSolutoPayment: parcelaProSoluto,
      constructionFee: taxaObraMes,
      total,
      incomeCommitmentPercentage: comprometimento,
      isConstructionFeeOverLimit,
      notes,
    });
  }

  const residualBalance = Math.max(0, saldoProSolutoRestante);

  return {
    flow,
    totalPaid,
    residualBalance,
    hasResidualBalance: residualBalance > 0,
    monthlyIncomeCeiling,
    commitmentPercentage,
    monthsToPayOff: monthsToPayOff || entry_term_months,
    balloonPayments: [],
    hasBalloonPayments: false,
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
    const currentDate = new Date(startDate.getFullYear(), startDate.getMonth() + month - 1, paymentDay);
    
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
    if (month === 1) notes = 'Início da simulação';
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
