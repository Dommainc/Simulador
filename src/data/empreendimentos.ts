// Re-export the EmpreendimentoData type from the hook for backwards compatibility
export type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';

// These legacy functions are kept for backwards compatibility but now operate on
// data passed directly. The hook useEmpreendimentoData is the single source of truth.
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';

// Empty static array - DB is now the single source of truth
export const EMPREENDIMENTOS: EmpreendimentoData[] = [];

export function getEmpreendimentoById(id: string): EmpreendimentoData | undefined {
  return undefined; // Always use the hook instead
}

export function getEmpreendimentoByName(name: string): EmpreendimentoData | undefined {
  return undefined; // Always use the hook instead
}

/**
 * Get the evolution percentage for a specific month index
 */
export function getMonthlyEvolutionPercentage(
  empreendimento: EmpreendimentoData | undefined,
  monthIndex: number
): number {
  if (!empreendimento || monthIndex < 0) return 0;
  if (empreendimento.monthlyEvolutionPercentages.length === 0) return 0;
  if (monthIndex >= empreendimento.monthlyEvolutionPercentages.length) {
    return empreendimento.monthlyEvolutionPercentages[empreendimento.monthlyEvolutionPercentages.length - 1] || 0;
  }
  return empreendimento.monthlyEvolutionPercentages[monthIndex] || 0;
}

/**
 * Get the month-over-month evolution delta
 */
export function getMonthlyEvolutionDelta(
  empreendimento: EmpreendimentoData | undefined,
  monthIndex: number
): number {
  if (!empreendimento || monthIndex < 0) return 0;
  
  const currentEvolution = getMonthlyEvolutionPercentage(empreendimento, monthIndex);
  const previousEvolution = monthIndex > 0 
    ? getMonthlyEvolutionPercentage(empreendimento, monthIndex - 1) 
    : 0;
  
  return Math.max(0, currentEvolution - previousEvolution);
}

/**
 * Calculate the construction fee for a specific month using bank financing norms
 * Formula: (financedValue * evolution%) * (annualRate / 12) * safetyBuffer
 */
export function calculateMonthlyConstructionFee(
  empreendimento: EmpreendimentoData | undefined,
  monthIndex: number,
  financedValue: number,
  annualRate: number = 9, // % a.a.
  safetyBuffer: number = 1.05
): number {
  const evolutionPercentage = getMonthlyEvolutionPercentage(empreendimento, monthIndex);
  const monthlyRate = (annualRate / 100) / 12;
  return (financedValue * (evolutionPercentage / 100)) * monthlyRate * safetyBuffer;
}

/**
 * Get the month index based on a date relative to the empreendimento start date
 */
export function getMonthIndexFromDate(
  empreendimento: EmpreendimentoData | undefined,
  date: Date
): number {
  if (!empreendimento) return -1;
  
  // The evolution array always starts from January of the start_date's year,
  // so we use Jan 1 of that year as the base reference — NOT the start_date itself.
  const startDate = new Date(empreendimento.startDate);
  const calendarBase = new Date(startDate.getFullYear(), 0, 1); // January 1st
  const yearDiff = date.getFullYear() - calendarBase.getFullYear();
  const monthDiff = date.getMonth() - calendarBase.getMonth();
  
  return yearDiff * 12 + monthDiff;
}
