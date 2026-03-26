/**
 * MCMV (Minha Casa Minha Vida) calculation module
 * - Pro-Soluto: 48 installments distributed across 5 bands
 * - Taxa de Obra: Compound growth construction fee estimate
 */

export interface MCMVBand {
  label: string;
  startMonth: number;
  endMonth: number;
  parcels: number;
  percentage: number;
}

export const MCMV_AUTO_BANDS: MCMVBand[] = [
  { label: 'Faixa 1', startMonth: 1,  endMonth: 10, parcels: 10, percentage: 45 },
  { label: 'Faixa 2', startMonth: 11, endMonth: 20, parcels: 10, percentage: 32 },
  { label: 'Faixa 3', startMonth: 21, endMonth: 30, parcels: 10, percentage: 16 },
  { label: 'Faixa 4', startMonth: 31, endMonth: 40, parcels: 10, percentage: 5  },
  { label: 'Faixa 5', startMonth: 41, endMonth: 48, parcels: 8,  percentage: 2  },
];

export const MCMV_MANUAL_BANDS: MCMVBand[] = [
  { label: 'Faixa 1', startMonth: 1,  endMonth: 10, parcels: 10, percentage: 40 },
  { label: 'Faixa 2', startMonth: 11, endMonth: 20, parcels: 10, percentage: 25 },
  { label: 'Faixa 3', startMonth: 21, endMonth: 30, parcels: 10, percentage: 18 },
  { label: 'Faixa 4', startMonth: 31, endMonth: 40, parcels: 10, percentage: 10 },
  { label: 'Faixa 5', startMonth: 41, endMonth: 48, parcels: 8,  percentage: 7  },
];

export interface MCMVFlowRow {
  month: number;
  installmentNumber: number;
  entryPayment: number;       // parcela pró-soluto
  constructionFee: number;    // fase de obra estimada
  total: number;
  incomeCommitmentPct: number;
  bandLabel: string;
}

export interface MCMVSummary {
  valorADistribuir: number;
  sumOfInstallments: number;
  difference: number;
  isBalanced: boolean;
  totalConstructionFee: number;
  constructionFeeOverSaleValuePct: number;
}

export interface MCMVInputs {
  valorVenda: number;
  financiamento: number;
  subsidio: number;
  fgts: number;
  ato: number;
  descontosCampanha: number;
  registroImoveis: number;
  primeiraPrestacao: number;
  rendaBruta: number;
  temFiador: boolean;
  hasDocumentacao: boolean;
  valorAvaliacao: number;
}

/**
 * Calculate the distributable value for MCMV pro-soluto
 */
export function calcularValorADistribuir(inputs: MCMVInputs): number {
  const {
    valorVenda, financiamento, subsidio, fgts, ato,
    descontosCampanha, registroImoveis, hasDocumentacao, valorAvaliacao,
  } = inputs;

  const documentacao = hasDocumentacao ? valorAvaliacao * 0.05 : 0;

  return Math.max(
    0,
    valorVenda - financiamento - subsidio - fgts - ato - descontosCampanha + registroImoveis + documentacao
  );
}

/**
 * Generate 48 pro-soluto installments distributed across bands
 */
export function generateMCMVProSolutoFlow(
  valorADistribuir: number,
  bands: MCMVBand[]
): { month: number; installmentNumber: number; entryPayment: number; bandLabel: string }[] {
  const rows: { month: number; installmentNumber: number; entryPayment: number; bandLabel: string }[] = [];

  for (const band of bands) {
    const bandTotal = valorADistribuir * (band.percentage / 100);
    const monthlyPayment = band.parcels > 0 ? bandTotal / band.parcels : 0;

    for (let m = band.startMonth; m <= band.endMonth; m++) {
      rows.push({
        month: m,
        installmentNumber: m,
        entryPayment: Math.round(monthlyPayment * 100) / 100,
        bandLabel: band.label,
      });
    }
  }

  // Fix rounding: adjust last installment so sum matches exactly
  const sum = rows.reduce((s, r) => s + r.entryPayment, 0);
  const diff = Math.round((valorADistribuir - sum) * 100) / 100;
  if (rows.length > 0 && Math.abs(diff) > 0) {
    rows[rows.length - 1].entryPayment = Math.round((rows[rows.length - 1].entryPayment + diff) * 100) / 100;
  }

  return rows;
}

/**
 * Generate 48 months of construction fee (taxa de obra) estimates
 *
 * Months 1-3: R$ 0
 * Month 4: primeiraPrestacao × 11.5%
 * Months 5-40: compound growth at 6.4% per month
 * Months 41-48: full primeiraPrestacao
 */
export function generateMCMVConstructionFees(primeiraPrestacao: number): number[] {
  const fees: number[] = [];

  for (let m = 1; m <= 48; m++) {
    if (m <= 3) {
      fees.push(0);
    } else if (m === 4) {
      fees.push(Math.round(primeiraPrestacao * 0.115 * 100) / 100);
    } else if (m <= 40) {
      // Compound growth from month 4 value
      const base = primeiraPrestacao * 0.115;
      const monthsOfGrowth = m - 4;
      const value = base * Math.pow(1.064, monthsOfGrowth);
      fees.push(Math.round(value * 100) / 100);
    } else {
      // Months 41-48: full first installment
      fees.push(Math.round(primeiraPrestacao * 100) / 100);
    }
  }

  return fees;
}

/**
 * Generate the complete MCMV flow combining pro-soluto and construction fees
 */
export function generateMCMVFlow(
  inputs: MCMVInputs,
  bands: MCMVBand[]
): { flow: MCMVFlowRow[]; summary: MCMVSummary } {
  const valorADistribuir = calcularValorADistribuir(inputs);
  const proSolutoRows = generateMCMVProSolutoFlow(valorADistribuir, bands);
  const constructionFees = generateMCMVConstructionFees(inputs.primeiraPrestacao);

  const flow: MCMVFlowRow[] = proSolutoRows.map((row, idx) => {
    const fee = constructionFees[idx] || 0;
    const total = row.entryPayment + fee;
    const commitment = inputs.rendaBruta > 0 ? (total / inputs.rendaBruta) * 100 : 0;

    return {
      month: row.month,
      installmentNumber: row.installmentNumber,
      entryPayment: row.entryPayment,
      constructionFee: fee,
      total,
      incomeCommitmentPct: Math.round(commitment * 100) / 100,
      bandLabel: row.bandLabel,
    };
  });

  const sumOfInstallments = flow.reduce((s, r) => s + r.entryPayment, 0);
  const roundedSum = Math.round(sumOfInstallments * 100) / 100;
  const difference = Math.round((valorADistribuir - roundedSum) * 100) / 100;

  const totalConstructionFee = flow.reduce((s, r) => s + r.constructionFee, 0);
  const constructionFeeOverSaleValuePct = inputs.valorVenda > 0
    ? (totalConstructionFee / inputs.valorVenda) * 100
    : 0;

  return {
    flow,
    summary: {
      valorADistribuir,
      sumOfInstallments: roundedSum,
      difference,
      isBalanced: Math.abs(difference) < 0.01,
      totalConstructionFee: Math.round(totalConstructionFee * 100) / 100,
      constructionFeeOverSaleValuePct: Math.round(constructionFeeOverSaleValuePct * 100) / 100,
    },
  };
}

/**
 * Generate MCMV flow with custom band percentages (manual mode)
 */
export function generateMCMVFlowWithCustomBands(
  inputs: MCMVInputs,
  customPercentages: number[] // 5 values, one per band
): { flow: MCMVFlowRow[]; summary: MCMVSummary } {
  const customBands: MCMVBand[] = MCMV_MANUAL_BANDS.map((band, i) => ({
    ...band,
    percentage: customPercentages[i] ?? band.percentage,
  }));
  return generateMCMVFlow(inputs, customBands);
}
