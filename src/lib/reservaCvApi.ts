/** Chamadas do navegador ao executor local da reserva no CV (só existe no servidor de desenvolvimento). */
import type { ParteSerie, ResultadoReserva } from '@/lib/reservaCv';

const BASE = '/__cv-local';

export interface EstadoReservaCv {
  status: 'nao_iniciada' | 'concluida' | 'id_pendente' | 'series_pendentes' | 'erro';
  idreservaInt: string;
  idReserva?: string;
  criada: boolean;
  seriesCriadas: number[];
  erro?: string;
  tentativas: number;
  atualizadoEm: string;
}

/** ID da reserva no CV: o campo do estado ou, em estados gravados antes, a resposta do POST. */
export function idDaReservaCv(estado: EstadoReservaCv | null | undefined): string | undefined {
  if (!estado) return undefined;
  const bruto = estado.idReserva ?? (estado as any).respostas?.reserva?.id;
  return bruto != null && bruto !== '' ? String(bruto) : undefined;
}

/** Link da reserva na tela de administração do CVCRM (abre na aba de informações). */
export function linkReservaCv(dominioCv: string, idReserva: string): string {
  return `${dominioCv.replace(/\/+$/, '')}/gestor/comercial/reservas/${encodeURIComponent(idReserva)}/administrar#index_informacoes`;
}

export interface RespostaReserva {
  resultado: ResultadoReserva;
  avisos: string[];
  diagnostico: Record<string, unknown>;
  credenciaisOk: boolean;
  criacaoLiberada: boolean;
  estado: EstadoReservaCv | null;
  idseriePorTipo: Record<string, number | null>;
  /** Endereço do CVCRM sem credenciais (para o link da reserva). */
  dominioCv?: string | null;
  erro?: string;
}

export interface PedidoReservaCv {
  simulacao: { id: string; status?: string | null; dados_completos: Record<string, any> | null };
  assinaturaCompleta: boolean;
  corretorCv: string | null;
  confirmar?: boolean;
}

async function pedir(acao: 'simular' | 'criar', pedido: PedidoReservaCv): Promise<RespostaReserva> {
  const r = await fetch(`${BASE}/reserva/${acao}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pedido),
  });
  const corpo = await r.json().catch(() => ({}));
  // 403/409 da criação trazem a resposta completa com `erro`; só 5xx e 4xx sem corpo viram exceção.
  if (!r.ok && !corpo?.resultado) throw new Error(corpo?.erro ?? 'Falha ao falar com o servidor local.');
  return corpo as RespostaReserva;
}

export const simularReservaCv = (p: PedidoReservaCv) => pedir('simular', p);
export const criarReservaCv = (p: PedidoReservaCv) => pedir('criar', p);

/** Tipos de série que o simulador lança no CV, na ordem em que aparecem. */
export const TIPOS_SERIE = ['Ato', 'Parcela Mensal', 'Intermediária', 'Financiamento', 'FGTS', 'Subsídio', 'Desconto', 'Bônus'] as const;

/** Forma de pagamento padrão da Domma: ato em Pix, o resto em boleto. */
export const formaPadraoDoTipo = (tipo: string) => (tipo === 'Ato' ? 'pix' : 'boleto');

export interface ParametrosCv {
  formaPorTipo: Record<string, string>;
  jurosCondicao: string;
  empreendimentoCv: Record<string, string>;
  integracao: { credenciaisOk: boolean; faltam: string[]; criacaoLiberada: boolean };
}

export async function carregarParametrosCv(): Promise<ParametrosCv> {
  const r = await fetch(`${BASE}/parametros`);
  if (!r.ok) throw new Error('Não foi possível ler os parâmetros.');
  return r.json();
}

export async function salvarParametrosCv(p: Omit<ParametrosCv, 'integracao'>): Promise<ParametrosCv> {
  const r = await fetch(`${BASE}/parametros`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
  if (!r.ok) throw new Error('Não foi possível salvar os parâmetros.');
  return r.json();
}

export interface TabelaCv { idtabela: number; nome: string; dataVigenciaDe: string | null; dataVigenciaAte: string | null; maximoParcelas: number | null }

export async function buscarTabelasCv(idEmpreendimentoCv: string): Promise<{ total: number; usaveis: TabelaCv[] }> {
  const r = await fetch(`${BASE}/tabelas/${encodeURIComponent(idEmpreendimentoCv)}`);
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo?.erro ?? 'Não foi possível buscar as tabelas no CV.');
  return corpo;
}

/** O corretor confirmou que o id da pessoa do CV é o cliente desta simulação. */
export async function confirmarPessoaCv(simulacaoId: string, idpessoa: string): Promise<string> {
  const r = await fetch(`${BASE}/reserva/pessoa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ simulacao: { id: simulacaoId }, idpessoa }),
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo?.erro ?? 'Não foi possível confirmar o cliente.');
  return String(corpo.idpessoa);
}

export interface AjusteSerieApi { dataInicial?: string | null; idindexador?: number | null; partes?: ParteSerie[] }

/** Grava os ajustes de vencimento e indexador por série; objeto vazio volta ao calculado. */
export async function salvarAjustesCv(simulacaoId: string, ajustes: Record<string, AjusteSerieApi>): Promise<void> {
  const r = await fetch(`${BASE}/reserva/ajustes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ simulacao: { id: simulacaoId }, ajustes }),
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo?.erro ?? 'Não foi possível salvar os ajustes.');
}
