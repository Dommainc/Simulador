/**
 * Textos e cálculos da tela inicial (Início), separados da tela para serem testáveis.
 * Tudo aqui é função pura: recebe dados e devolve o que a tela mostra.
 */
import { passosDoTipo, tipoDaSimulacao } from '@/lib/tiposDeVenda';
import type { WizardStep } from '@/types/proposal';

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const mesmoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const ontem = (agora: Date) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1);

const diaMes = (d: Date) => `${d.getDate()} ${MESES_CURTOS[d.getMonth()]}`;

/** "há 20 min", "há 2 h", "ontem" ou "22 nov". */
export function quandoRelativo(iso: string | null | undefined, agora = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const minutos = Math.floor((agora.getTime() - d.getTime()) / 60_000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  if (mesmoDia(d, agora)) return `há ${Math.floor(minutos / 60)} h`;
  if (mesmoDia(d, ontem(agora))) return 'ontem';
  return diaMes(d);
}

/** "hoje, 09:12", "ontem" ou "22 nov": quando a simulação foi aprovada. */
export function quandoAprovada(iso: string | null | undefined, agora = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  if (mesmoDia(d, agora)) {
    return `hoje, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (mesmoDia(d, ontem(agora))) return 'ontem';
  return diaMes(d);
}

/** "2 simulações voltaram para correção e 3 rascunhos esperam por você." */
export function fraseDoInicio(corrigir: number, rascunhos: number): string {
  const partes: string[] = [];
  if (corrigir > 0) {
    partes.push(corrigir === 1 ? '1 simulação voltou para correção' : `${corrigir} simulações voltaram para correção`);
  }
  if (rascunhos > 0) {
    partes.push(rascunhos === 1 ? '1 rascunho espera por você' : `${rascunhos} rascunhos esperam por você`);
  }
  if (partes.length === 0) return 'Tudo em dia por aqui.';
  return `${partes.join(' e ')}.`;
}

/** "R$ 236 mil" (ou "R$ 1,2 mi"): valor de entrada da faixa do mapa. */
export function valorCurto(v: number): string {
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  return `R$ ${Math.round(v / 1000).toLocaleString('pt-BR')} mil`;
}

/** "jun/2029" a partir de uma data. */
export function mesAno(d: Date): string {
  return `${MESES_CURTOS[d.getMonth()]}/${d.getFullYear()}`;
}

/**
 * Mês de entrega previsto: o primeiro mês em que a curva de obra chega a 100%.
 * A curva começa em janeiro do ano de início do empreendimento (mesma regra do motor).
 */
export function entregaPrevista(startDate: string | null | undefined, curva: number[]): Date | null {
  if (!startDate || curva.length === 0) return null;
  const ano = Number(startDate.slice(0, 4));
  if (!ano) return null;
  const indice = curva.findIndex((p) => p >= 100);
  if (indice < 0) return null;
  return new Date(ano, indice, 1);
}

/** Nome comparável: sem acento, minúsculo, sem espaços repetidos. */
export function nomeComparavel(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface EtapaRascunho {
  /** Etapa em que o rascunho parou, contando a partir de 1. */
  atual: number;
  total: number;
  rotulo: string;
}

/**
 * Em que etapa um rascunho parou, deduzido do que já foi preenchido: a primeira
 * etapa ainda incompleta. O sistema não grava a etapa; isto é uma estimativa a
 * partir dos dados salvos.
 */
export function etapaDoRascunho(dados: any): EtapaRascunho {
  const passos = passosDoTipo(tipoDaSimulacao(dados?.simulation_params));
  const preenchida: Partial<Record<WizardStep, boolean>> = {
    clients: !!dados?.clients?.[0]?.full_name,
    intermediaries: !!(dados?.intermediary?.imobiliaria_name || dados?.intermediary?.corretor_name),
    property: Number(dados?.property?.sale_value) > 0,
    approval: Number(dados?.approval_letter?.financed_value) > 0,
    simulation: Number(dados?.simulation_params?.entry_ato) > 0,
  };
  const indice = passos.findIndex((p) => !preenchida[p.key]);
  const passo = passos[indice < 0 ? passos.length - 1 : indice];
  return { atual: passo.number, total: passos.length, rotulo: passo.label };
}
