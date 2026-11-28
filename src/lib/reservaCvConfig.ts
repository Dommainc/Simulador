/**
 * Configuração da reserva no CV, por empreendimento: tabela de preço, tipo de venda e se
 * a criação é automática. Enquanto não há migration autorizada, fica num arquivo local
 * (`.cv-local/config.json`, fora do git) servido pelo servidor de desenvolvimento.
 */
export interface ConfigReservaCv {
  idtabela: number | null;
  idtipovenda: number | null;
  /** Criar a reserva sozinho quando todos assinarem. Desligado por padrão. */
  automatica: boolean;
}

export const CONFIG_RESERVA_PADRAO: ConfigReservaCv = { idtabela: null, idtipovenda: null, automatica: false };

export const configuracaoCompleta = (c?: Partial<ConfigReservaCv> | null): boolean =>
  !!c && c.idtabela != null && c.idtipovenda != null;

const numero = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.trim() === '') return null;
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
};

/** Aceita entrada solta (formulário, JSON) e devolve uma configuração válida. */
export function normalizarConfigReserva(bruto: unknown): ConfigReservaCv {
  const b = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>;
  const idtabela = numero(b.idtabela);
  const idtipovenda = numero(b.idtipovenda);
  // Automática só faz sentido com a configuração completa.
  const automatica = b.automatica === true && idtabela != null && idtipovenda != null;
  return { idtabela, idtipovenda, automatica };
}

export type ConfigsReserva = Record<string, ConfigReservaCv>;

const BASE = '/__cv-local';

/** Só existe no servidor de desenvolvimento. */
// `?.`: este arquivo também é carregado pelo servidor do Vite (dev/cvLocal.ts), onde não há import.meta.env.
export const reservaCvDisponivel = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV;

/**
 * Quem pode configurar a reserva. A permissão `reservas_cv.configurar` só passa a existir no
 * banco quando a migração for aplicada; até lá (ambiente local) vale também quem já gerencia
 * empreendimentos, senão ninguém enxergaria a tela.
 */
export const podeConfigurarReservaCv = (pode: (p: 'reservas_cv.configurar' | 'empreendimentos.gerenciar') => boolean): boolean =>
  pode('reservas_cv.configurar') || pode('empreendimentos.gerenciar');

export async function carregarConfigsReserva(): Promise<ConfigsReserva> {
  if (!reservaCvDisponivel) return {};
  const r = await fetch(`${BASE}/config`);
  if (!r.ok) throw new Error('Não foi possível ler a configuração da reserva.');
  const dados = (await r.json()) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(dados).map(([id, c]) => [id, normalizarConfigReserva(c)]));
}

export async function salvarConfigReserva(empreendimentoId: string, config: ConfigReservaCv): Promise<ConfigReservaCv> {
  const r = await fetch(`${BASE}/config/${encodeURIComponent(empreendimentoId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(normalizarConfigReserva(config)),
  });
  if (!r.ok) throw new Error('Não foi possível salvar a configuração da reserva.');
  return normalizarConfigReserva(await r.json());
}
