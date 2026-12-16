import { clientesParaAssinar } from '@/lib/marcadoresAssinatura';

/**
 * Regras da assinatura eletrônica da intenção de compra, fora dos componentes para
 * serem testadas. Os status seguem o módulo do DocuSign (supabase/functions/_shared).
 */

export type StatusAssinatura = 'enviado' | 'em_assinatura' | 'assinado' | 'recusado' | 'anulado' | 'falhou';
export type StatusSignatarioAssinatura = 'aguardando' | 'enviado' | 'em_assinatura' | 'assinado' | 'recusado' | 'falhou';

export interface SignatarioAssinatura {
  ordem: number;
  nome: string;
  email: string;
  status: StatusSignatarioAssinatura;
  assinadoEm: string | null;
}

export interface AssinaturaSimulacao {
  envelopeId: string;
  status: StatusAssinatura;
  signatarios: SignatarioAssinatura[];
  enviadoEm: string;
  /** Anexo do PDF assinado no pré-cadastro do CV (só depois de todos assinarem). */
  cv?: { precadastroId: string | null; enviadoEm: string | null; erro: string | null };
}

export type AssinaturaFiltro = 'todas' | 'sem' | 'andamento' | 'assinadas' | 'recusadas';

export const ROTULO_FILTRO_ASSINATURA: Record<AssinaturaFiltro, string> = {
  todas: 'Todas',
  sem: 'Sem assinatura',
  andamento: 'Em andamento',
  assinadas: 'Assinadas',
  recusadas: 'Recusadas',
};

export const ROTULO_STATUS_SIGNATARIO: Record<StatusSignatarioAssinatura, string> = {
  aguardando: 'Aguardando a vez',
  enviado: 'E-mail enviado',
  em_assinatura: 'Abriu o documento',
  assinado: 'Assinou',
  recusado: 'Recusou',
  falhou: 'Falha no envio',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailValido = (email?: string | null): boolean => EMAIL.test((email ?? '').trim());

export interface ClienteParaAssinatura {
  full_name?: string;
  email?: string;
  isMainProponent?: boolean;
}

/** Quem assina e em que ordem: titular primeiro, depois os associados. */
export function signatariosDaSimulacao(clientes: ClienteParaAssinatura[]) {
  return clientesParaAssinar(clientes).map((c, i) => ({
    ordem: i + 1,
    nome: (c.full_name ?? '').trim(),
    email: (c.email ?? '').trim(),
    titular: i === 0,
  }));
}

/** Motivos que impedem o envio: cliente sem nome ou sem e-mail válido. */
export function problemasDoEnvio(clientes: ClienteParaAssinatura[]): string[] {
  if (clientes.length === 0) return ['A simulação não tem clientes.'];
  return signatariosDaSimulacao(clientes).flatMap((s) => {
    const quem = s.nome || `Cliente ${s.ordem}`;
    return emailValido(s.email) ? [] : [`${quem} não tem um e-mail válido no cadastro.`];
  });
}

/** Envelope ainda em curso: o corretor acompanha, não envia de novo. */
export const assinaturaEmAndamento = (a?: AssinaturaSimulacao | null): boolean =>
  !!a && (a.status === 'enviado' || a.status === 'em_assinatura');

/**
 * Assinatura completa: o envelope concluído E todos os signatários assinaram. É o que
 * libera a criação da reserva no CV; envelope marcado como concluído, mas com alguém
 * pendente, não basta.
 */
export const assinaturaCompleta = (a?: AssinaturaSimulacao | null): boolean =>
  !!a && a.status === 'assinado' && a.signatarios.length > 0 && a.signatarios.every((s) => s.status === 'assinado');

/**
 * Verdadeiro só na virada para completa (ou na primeira leitura já completa), para o
 * evento "assinatura concluída" disparar uma única vez por envelope.
 */
export const acabouDeCompletar = (
  anterior: AssinaturaSimulacao | null | undefined,
  atual: AssinaturaSimulacao | null | undefined,
): boolean => assinaturaCompleta(atual) && !assinaturaCompleta(anterior);

/**
 * Pode enviar: simulação aprovada, sem envelope em curso nem já assinado (recusado,
 * anulado ou com falha pode ser enviado de novo), e a pessoa não é só o corretor
 * vinculado (que apenas consulta).
 */
export function podeEnviarParaAssinatura(
  simulacao: { status?: string | null },
  assinatura: AssinaturaSimulacao | null | undefined,
  somenteLeitura: boolean,
): boolean {
  if (somenteLeitura) return false;
  if ((simulacao.status || 'rascunho') !== 'aprovada') return false;
  if (assinatura && (assinaturaEmAndamento(assinatura) || assinatura.status === 'assinado')) return false;
  return true;
}

/** O que o menu destaca para a simulação aprovada. */
export type AcaoAssinatura = 'enviar' | 'acompanhar' | 'baixar';

export function acaoDeAssinatura(a?: AssinaturaSimulacao | null): AcaoAssinatura {
  if (!a) return 'enviar';
  if (a.status === 'assinado') return 'baixar';
  if (assinaturaEmAndamento(a)) return 'acompanhar';
  return 'enviar';
}

export type TomAssinatura = 'neutro' | 'andamento' | 'sucesso' | 'erro';

/** Texto curto e cor do andamento, mostrados na linha da simulação. */
export function resumoDaAssinatura(a?: AssinaturaSimulacao | null): { texto: string; tom: TomAssinatura } {
  if (!a) return { texto: 'Enviar para assinatura', tom: 'neutro' };
  const total = a.signatarios.length;
  const assinaram = a.signatarios.filter((s) => s.status === 'assinado').length;
  switch (a.status) {
    case 'assinado':
      return { texto: 'Assinada', tom: 'sucesso' };
    case 'recusado':
      return { texto: 'Recusada', tom: 'erro' };
    case 'anulado':
      return { texto: 'Envio anulado', tom: 'neutro' };
    case 'falhou':
      return { texto: 'Falha no envio', tom: 'erro' };
    default:
      return { texto: `Assinatura ${assinaram} de ${total}`, tom: 'andamento' };
  }
}

/** Quem é o próximo a assinar (só com o envelope em curso). */
export function proximoASssinar(a?: AssinaturaSimulacao | null): SignatarioAssinatura | null {
  if (!assinaturaEmAndamento(a)) return null;
  return [...a!.signatarios].sort((x, y) => x.ordem - y.ordem).find((s) => s.status !== 'assinado') ?? null;
}

export function passaNoFiltroDeAssinatura(
  filtro: AssinaturaFiltro | undefined,
  a: AssinaturaSimulacao | null | undefined,
): boolean {
  switch (filtro ?? 'todas') {
    case 'todas':
      return true;
    case 'sem':
      return !a || a.status === 'anulado';
    case 'andamento':
      return assinaturaEmAndamento(a);
    case 'assinadas':
      return a?.status === 'assinado';
    case 'recusadas':
      return a?.status === 'recusado';
  }
}
