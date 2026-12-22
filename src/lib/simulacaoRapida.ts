import { calcularProSoluto, calculateMonthlyIncomeCeiling } from '@/lib/proSolutoCalculations';
import type { ApprovalLetter, Property, SimulationParams } from '@/types/proposal';

/**
 * Simulação rápida: uma conta de bolso, sem cliente e sem salvar. Reaproveita a regra
 * única da entrada (calcularProSoluto) e o teto de comprometimento de renda do fluxo
 * completo (30%, ou 35% com fiador).
 */
export interface EntradaSimulacaoRapida {
  valorImovel: number;
  /** Valor de avaliação (base da documentação). Sem ele, vale o valor do imóvel. */
  valorAvaliacao?: number;
  renda: number;
  financiamento: number;
  subsidio: number;
  fgts: number;
  ato: number;
  comAvalista: boolean;
  /** Documentação de 5% do imóvel entra no que o cliente paga na entrada. */
  comDocumentacao: boolean;
  /** Desconto sobre o valor de venda (limitado a LIMITE_DESCONTO). */
  desconto?: number;
}

/** O mesmo teto de desconto da simulação completa (etapa Simulação). */
export const LIMITE_DESCONTO = 60000;

/** Desconto válido: nunca negativo nem acima do teto. */
export function descontoValido(v: number | undefined): number {
  const d = Number.isFinite(v) && (v as number) > 0 ? (v as number) : 0;
  return Math.min(d, LIMITE_DESCONTO);
}

export interface ResultadoSimulacaoRapida {
  desconto: number;
  /** Valor de venda menos o desconto. */
  valorFinal: number;
  documentacao: number;
  totalAPagar: number;
  atoEfetivo: number;
  /** O que sobra para parcelar depois do ato. */
  proSoluto: number;
  /** Quanto da renda pode ir para parcelas por mês. */
  tetoMensal: number;
  /**
   * Menor número de parcelas que cabe no teto mensal. Não considera a taxa de obra nem a
   * prestação do financiamento, que a simulação completa soma ao fluxo. Nulo sem renda.
   */
  parcelasMinimas: number | null;
}

const positivo = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

/** Primeiro dia do mês seguinte, no formato AAAA-MM-01 (mesma data inicial do fluxo completo). */
function primeiroDiaDoProximoMes(hoje = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

const normalizarNome = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Acha, no cadastro, o empreendimento que o mapa (CV) chama por nome. O cronograma de obra
 * e o limite de parcelas moram no cadastro, então sem esse vínculo a taxa de obra sai errada.
 * Ignora acento, caixa e pontuação; aceita um nome contido no outro só se houver um único
 * candidato (nunca adivinha entre vários).
 */
export function acharEmpreendimentoPorNome<T extends { name: string }>(nome: string | undefined, lista: T[]): T | undefined {
  const alvo = normalizarNome(nome ?? '');
  if (!alvo) return undefined;
  const exato = lista.find((e) => normalizarNome(e.name) === alvo);
  if (exato) return exato;
  const parecidos = lista.filter((e) => {
    const n = normalizarNome(e.name);
    return n.length > 0 && (n.includes(alvo) || alvo.includes(n));
  });
  return parecidos.length === 1 ? parecidos[0] : undefined;
}

export interface UnidadeDoMapa {
  bloco?: string;
  unit?: string;
  empreendimento_name?: string;
  sale_value: number;
  appraisal_value?: number;
}

/**
 * Monta os dados que o cálculo do fluxo espera, com os mesmos padrões da simulação
 * completa (vencimento dia 15, juros de 9% a.a., início no mês seguinte).
 */
export function montarDadosRapida(
  unidade: UnidadeDoMapa & { empreendimento_id?: string },
  e: Pick<EntradaSimulacaoRapida, 'financiamento' | 'subsidio' | 'fgts' | 'ato' | 'comAvalista' | 'comDocumentacao' | 'desconto'> & {
    primeiraPrestacao: number;
  },
): { property: Property; approvalLetter: ApprovalLetter; simulationParams: SimulationParams } {
  return {
    property: { ...unidade },
    approvalLetter: {
      approved_value: positivo(e.financiamento),
      subsidy: positivo(e.subsidio),
      fgts: positivo(e.fgts),
      entry_value: 0,
      financed_value: positivo(e.financiamento),
      first_installment: positivo(e.primeiraPrestacao),
      bank: 'Caixa',
      amortization_system: 'SAC',
    },
    simulationParams: {
      simulation_start_date: primeiroDiaDoProximoMes(),
      construction_months: 20,
      construction_rate: 0.009,
      entry_bands: [],
      construction_phases: [],
      apply_annual_adjustment: false,
      has_documentation: e.comDocumentacao,
      discount: descontoValido(e.desconto),
      has_guarantor: e.comAvalista,
      entry_ato: positivo(e.ato),
      construction_start_month: 1,
      payment_day: 15,
      financing_interest_rate: 9,
    },
  };
}

export function calcularSimulacaoRapida(e: EntradaSimulacaoRapida): ResultadoSimulacaoRapida {
  const venda = positivo(e.valorImovel);
  const entrada = calcularProSoluto({
    saleValue: venda,
    appraisalValue: positivo(e.valorAvaliacao ?? 0) || venda,
    financedValue: positivo(e.financiamento),
    subsidy: positivo(e.subsidio),
    fgts: positivo(e.fgts),
    discount: descontoValido(e.desconto),
    entryAto: positivo(e.ato),
    hasDocumentation: e.comDocumentacao,
  });
  const tetoMensal = Math.round(calculateMonthlyIncomeCeiling(positivo(e.renda), e.comAvalista) * 100) / 100;
  const parcelasMinimas =
    tetoMensal > 0 ? (entrada.proSolutoReal > 0 ? Math.ceil(entrada.proSolutoReal / tetoMensal) : 0) : null;

  const desconto = descontoValido(e.desconto);
  return {
    desconto,
    valorFinal: Math.max(0, venda - desconto),
    documentacao: entrada.documentationCost,
    totalAPagar: entrada.totalAPagar,
    atoEfetivo: entrada.atoEfetivo,
    proSoluto: entrada.proSolutoReal,
    tetoMensal,
    parcelasMinimas,
  };
}
