// Re-export the EmpreendimentoData type from the hook for backwards compatibility
export type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';

// These legacy functions are kept for backwards compatibility but now operate on
// data passed directly. The hook useEmpreendimentoData is the single source of truth.
import type { EmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { parseDataLocal } from '@/lib/calculations';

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
 * Calculate the construction fee for a specific month
 * Formula: firstInstallment * (evolution% / 100) + 50
 */
export function calculateMonthlyConstructionFee(
  empreendimento: EmpreendimentoData | undefined,
  monthIndex: number,
  firstInstallment: number
): number {
  const evolutionPercentage = getMonthlyEvolutionPercentage(empreendimento, monthIndex);
  return firstInstallment * (evolutionPercentage / 100) + 50;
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
  //
  // parseDataLocal e não `new Date(...)`: as datas de início vêm como
  // 'AAAA-MM-01' e eram lidas como meia-noite UTC. Em UTC−3, um empreendimento
  // que começa em 1º de janeiro caía no dia 31/12 do ano anterior, e a base do
  // calendário ia parar um ano antes — deslocando TODA a leitura da curva de
  // obra em 12 meses. "Reserva Equitativa" (início 2026-01-01) estava nessa
  // situação; só não produziu erro visível porque sua curva tem um único mês
  // cadastrado, e a busca devolve o mesmo valor para qualquer índice.
  const startDate = parseDataLocal(empreendimento.startDate);
  const calendarBase = new Date(startDate.getFullYear(), 0, 1); // January 1st
  const yearDiff = date.getFullYear() - calendarBase.getFullYear();
  const monthDiff = date.getMonth() - calendarBase.getMonth();

  return yearDiff * 12 + monthDiff;
}
