/** Chamadas do navegador ao executor local da reserva no CV (só existe no servidor de desenvolvimento). */
import type { ResultadoReserva } from '@/lib/reservaCv';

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

export interface RespostaReserva {
  resultado: ResultadoReserva;
  avisos: string[];
  diagnostico: Record<string, unknown>;
  credenciaisOk: boolean;
  criacaoLiberada: boolean;
  estado: EstadoReservaCv | null;
  idseriePorTipo: Record<string, number | null>;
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

export async function carregarSeriesCv(): Promise<Record<string, number | null>> {
  const r = await fetch(`${BASE}/series`);
  return r.ok ? r.json() : {};
}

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

/** Sugestão de idserie pelo catálogo de séries do CV (nome igual ao do tipo). */
export async function sugerirSeriesCv(tipos: string[]): Promise<Record<string, number | null>> {
  const r = await fetch(`${BASE}/series/sugestao`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipos }) });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(corpo?.erro ?? 'Não foi possível consultar o catálogo de séries.');
  return corpo;
}

export async function salvarSeriesCv(series: Record<string, number | null>): Promise<Record<string, number | null>> {
  const r = await fetch(`${BASE}/series`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(series) });
  if (!r.ok) throw new Error('Não foi possível salvar os idserie.');
  return r.json();
}
