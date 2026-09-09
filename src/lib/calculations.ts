import type { Client } from '@/types/proposal';

export function calculateTotalFamilyIncome(clients: Client[]): number {
  return clients.reduce((sum, client) => sum + (client.monthly_income || 0), 0);
}

// generatePaymentFlow, distributeEntryPayments, calculateIncomeCommitment,
// calculateEffectiveEntry, getPhaseAtMonth e calculateConstructionFee foram
// removidas: era o motor de cálculo de uma geração anterior do sistema,
// substituído por generateIncomeBasedProSolutoFlow em proSolutoCalculations.ts,
// e não tinha nenhum chamador restante. A remoção do campo entry_term_months
// (do qual todo esse bloco dependia) tornou isso explícito.

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatPercentage(value: number, decimals: number = 2): string {
  return `${value.toFixed(decimals)}%`;
}

export function parseCurrency(value: string): number {
  const cleaned = value.replace(/[^\d,.-]/g, '').replace(',', '.');
  return parseFloat(cleaned) || 0;
}

export function validateCPF(cpf: string): boolean {
  const cleaned = cpf.replace(/\D/g, '');
  
  if (cleaned.length !== 11) return false;
  if (/^(\d)\1+$/.test(cleaned)) return false;
  
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cleaned.charAt(i)) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== parseInt(cleaned.charAt(9))) return false;
  
  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cleaned.charAt(i)) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10 || remainder === 11) remainder = 0;
  if (remainder !== parseInt(cleaned.charAt(10))) return false;
  
  return true;
}

export function formatCPF(cpf: string): string {
  const cleaned = cpf.replace(/\D/g, '');
  return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
}

export function formatPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 11) {
    return cleaned.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  }
  if (cleaned.length === 10) {
    return cleaned.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }
  return phone;
}

export function formatDate(date: string): string {
  // Parse YYYY-MM-DD as local date to avoid UTC day shift
  const d = new Date(date + 'T12:00:00');
  return d.toLocaleDateString('pt-BR');
}

/**
 * Converte 'AAAA-MM-DD' em Date no fuso local, sem deslocamento.
 *
 * `new Date('2026-01-01')` é interpretado como meia-noite UTC. No Brasil
 * (UTC−3) isso vira 31/12/2025 21h local, então getMonth() e getFullYear()
 * devolvem o mês e o ano ANTERIORES. Para datas em 1º de janeiro o ano inteiro
 * vira — e todas as datas do sistema (início de simulação e início de obra) são
 * dia 1º.
 *
 * Ancorar ao meio-dia mantém a data correta em qualquer fuso entre UTC−11 e
 * UTC+12. É o mesmo recurso que formatDate/formatDateFull já usavam; esta função
 * existe para que o cálculo use o mesmo critério, em vez de repetir a string.
 */
export function parseDataLocal(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

/**
 * Clamp a day to the last valid day of the given month/year.
 * E.g. day=31, month=1(Feb), year=2026 → 28
 */
export function clampDay(day: number, month: number, year: number): number {
  // month is 0-indexed (JS Date convention)
  const lastDay = new Date(year, month + 1, 0).getDate();
  return Math.min(day, lastDay);
}

/**
 * Build a Date using a specific payment day, clamping to the last valid day of the month.
 */
export function buildPaymentDate(year: number, month: number, paymentDay: number): Date {
  const clampedDay = clampDay(paymentDay, month, year);
  return new Date(year, month, clampedDay);
}

/**
 * Format a date string (YYYY-MM-DD) as DD/MM/AAAA (Brazilian full format).
 */
export function formatDateFull(date: string): string {
  const d = new Date(date + 'T12:00:00');
  const day = String(d.getDate()).padStart(2, '0');
  const mon = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${mon}/${year}`;
}
