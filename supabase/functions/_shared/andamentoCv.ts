/**
 * Andamento do cliente no CV: lê no CVDW (só leitura) os pré-cadastros e as reservas que
 * mudaram desde a última leitura e calcula, para cada simulação com pré-cadastro, a etapa
 * a mostrar e se já virou venda.
 *
 * Sem dependência de Deno nem de Node: a leitura das páginas e a gravação vêm de fora, para
 * a mesma lógica rodar na função do Supabase, no modo local (dev/) e nos testes.
 *
 * Campos usados (CVDW, conferidos em 18/12/2026):
 *  - /precadastros: idprecadastro, idsituacao, situacao, data_ultima_alteracao_situacao, referencia_data
 *  - /reservas: idreserva, idprecadastro, idsituacao, situacao, data_ultima_alteracao_situacao,
 *    data_venda, referencia_data
 */

export interface LinhaPreCadastroCv {
  idprecadastro: number | string;
  idsituacao?: number | string | null;
  situacao?: string | null;
  data_ultima_alteracao_situacao?: string | null;
  referencia_data?: string | null;
}

export interface LinhaReservaCv {
  idreserva: number | string;
  idprecadastro?: number | string | null;
  idsituacao?: number | string | null;
  situacao?: string | null;
  data_ultima_alteracao_situacao?: string | null;
  data_venda?: string | null;
  referencia_data?: string | null;
}

export interface PaginaCvdw<T> {
  dados: T[];
  total_de_paginas: number;
}

export type LerPagina = <T>(caminho: '/precadastros' | '/reservas', pagina: number, aPartirDe: string | null) => Promise<PaginaCvdw<T>>;

/** A simulação como está no banco (só o que a conta precisa). */
export interface SimulacaoComPre {
  id: string;
  precadastro: string;
  cv_etapa: string | null;
  cv_etapa_em: string | null;
  cv_idreserva: number | null;
  cv_vendido_em: string | null;
}

export interface AtualizacaoAndamento {
  id: string;
  cv_etapa: string | null;
  cv_etapa_em: string | null;
  cv_idreserva: number | null;
  cv_vendido_em: string | null;
}

export interface SituacaoCv {
  id: number;
  nome: string;
}

const MAX_PAGINAS = 40; // 500 por página: 20 mil registros por leitura, bem acima do volume atual

const limpo = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim();
const numero = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * "2026-12-10 16:03:57" (horário de Brasília, como o CV devolve) → ISO com fuso.
 * Vazio ou ilegível → null.
 */
export function dataDoCv(v: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(limpo(v));
  if (!m) return null;
  const [, a, me, d, h = '00', mi = '00', s = '00'] = m;
  if (a === '0000') return null;
  return new Date(`${a}-${me}-${d}T${h}:${mi}:${s}-03:00`).toISOString();
}

/** O CV recusou por excesso de consultas (aceita cerca de 20 por minuto, somando todo o sistema). */
export class LimiteDoCv extends Error {}

/** O CV avisa o limite com 429 ou, às vezes, só no texto da resposta. */
export const limitouConsultas = (status: number, corpo: string) =>
  status === 429 || (status !== 200 && /too many requests/i.test(corpo));

/** Esperas entre tentativas. Somam mais de um minuto, a janela do limite do CV. */
export const ESPERAS_LIMITE_MS = [10_000, 25_000, 40_000];

/**
 * Repete a leitura quando o CV limita as consultas (a tela inicial abre o mapa ao mesmo tempo,
 * que gasta o limite sozinho). As esperas valem para a rodada toda, não por página, para não
 * passar do tempo da função. Outros erros não são repetidos.
 */
export function comEspera(
  ler: LerPagina,
  esperar: (ms: number) => Promise<unknown> = (ms) => new Promise((ok) => setTimeout(ok, ms)),
  esperas: number[] = ESPERAS_LIMITE_MS,
): LerPagina {
  const restantes = [...esperas];
  return async <T>(caminho: '/precadastros' | '/reservas', pagina: number, aPartirDe: string | null) => {
    for (;;) {
      try {
        return await ler<T>(caminho, pagina, aPartirDe);
      } catch (e) {
        const ms = e instanceof LimiteDoCv ? restantes.shift() : undefined;
        if (ms === undefined) throw e;
        await esperar(ms);
      }
    }
  };
}

/** Lê todas as páginas de um recurso do CVDW a partir de uma referência. */
export async function lerTudo<T>(ler: LerPagina, caminho: '/precadastros' | '/reservas', aPartirDe: string | null): Promise<T[]> {
  const primeira = await ler<T>(caminho, 1, aPartirDe);
  let todos = [...(primeira.dados ?? [])];
  const total = Math.min(Number(primeira.total_de_paginas) || 1, MAX_PAGINAS);
  for (let p = 2; p <= total; p++) todos = todos.concat((await ler<T>(caminho, p, aPartirDe)).dados ?? []);
  return todos;
}

/** A maior referencia_data lida (texto "AAAA-MM-DD hh:mm:ss" compara em ordem), ou a anterior. */
export function novaReferencia(linhas: { referencia_data?: string | null }[], anterior: string | null): string | null {
  let maior = anterior;
  for (const l of linhas) {
    const r = limpo(l.referencia_data);
    if (/^\d{4}-\d{2}-\d{2}/.test(r) && (!maior || r > maior)) maior = r;
  }
  return maior;
}

/** Junta as situações de reserva vistas agora às já conhecidas (por id; o nome mais recente vale). */
export function juntarSituacoes(conhecidas: SituacaoCv[], reservas: LinhaReservaCv[]): SituacaoCv[] {
  const mapa = new Map<number, string>();
  for (const s of conhecidas ?? []) if (numero(s?.id)) mapa.set(Number(s.id), limpo(s.nome));
  for (const r of reservas) {
    const id = numero(r.idsituacao);
    const nome = limpo(r.situacao);
    if (id && nome) mapa.set(id, nome);
  }
  return [...mapa.entries()].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Para cada pré-cadastro, a reserva que vale: a mais recente (maior idreserva). Um
 * pré-cadastro pode ter várias (reserva cancelada e refeita, distrato e nova venda).
 */
export function reservaPorPreCadastro(reservas: LinhaReservaCv[]): Map<string, LinhaReservaCv> {
  const mapa = new Map<string, LinhaReservaCv>();
  for (const r of reservas) {
    const pre = numero(r.idprecadastro);
    const id = numero(r.idreserva);
    if (!pre || !id) continue;
    const atual = mapa.get(String(pre));
    if (!atual || id > Number(atual.idreserva)) mapa.set(String(pre), r);
  }
  return mapa;
}

/**
 * Calcula o que muda em cada simulação com o que foi lido agora. Só devolve as que mudaram.
 *
 * - Etapa: a da reserva (lida agora, ou a já gravada, se a reserva não mudou); sem reserva,
 *   a do pré-cadastro.
 * - Uma reserva já gravada que não veio nesta leitura não é trocada pela etapa do
 *   pré-cadastro (a reserva tem precedência).
 * - Venda: na primeira vez que a reserva chega a uma situação de venda, grava a data da venda
 *   (ou, sem ela, a da mudança de situação). Depois disso a data não muda.
 * - Falha de leitura não chega aqui: quem chama só grava o que leu.
 */
export function calcularAndamento(
  simulacoes: SimulacaoComPre[],
  pres: LinhaPreCadastroCv[],
  reservas: LinhaReservaCv[],
  situacoesVenda: number[],
): AtualizacaoAndamento[] {
  const prePorId = new Map<string, LinhaPreCadastroCv>();
  for (const p of pres) {
    const id = numero(p.idprecadastro);
    if (id) prePorId.set(String(id), p);
  }
  const reservaDoPre = reservaPorPreCadastro(reservas);
  const venda = new Set(situacoesVenda.map(Number));
  const saida: AtualizacaoAndamento[] = [];

  for (const s of simulacoes) {
    const chave = String(numero(s.precadastro) ?? '');
    if (!chave) continue;
    const reserva = reservaDoPre.get(chave);
    const pre = prePorId.get(chave);
    let novo: AtualizacaoAndamento = {
      id: s.id, cv_etapa: s.cv_etapa, cv_etapa_em: s.cv_etapa_em, cv_idreserva: s.cv_idreserva, cv_vendido_em: s.cv_vendido_em,
    };

    if (reserva && (s.cv_idreserva == null || Number(reserva.idreserva) >= s.cv_idreserva)) {
      novo = {
        ...novo,
        cv_etapa: limpo(reserva.situacao) || novo.cv_etapa,
        cv_etapa_em: dataDoCv(reserva.data_ultima_alteracao_situacao) ?? novo.cv_etapa_em,
        cv_idreserva: Number(reserva.idreserva),
      };
      if (!novo.cv_vendido_em && venda.has(Number(reserva.idsituacao))) {
        novo.cv_vendido_em = dataDoCv(reserva.data_venda) ?? dataDoCv(reserva.data_ultima_alteracao_situacao);
      }
    } else if (pre && s.cv_idreserva == null) {
      novo = {
        ...novo,
        cv_etapa: limpo(pre.situacao) || novo.cv_etapa,
        cv_etapa_em: dataDoCv(pre.data_ultima_alteracao_situacao) ?? novo.cv_etapa_em,
      };
    } else {
      continue;
    }

    const mudou = (['cv_etapa', 'cv_etapa_em', 'cv_idreserva', 'cv_vendido_em'] as const).some((k) => novo[k] !== s[k]);
    if (mudou) saida.push(novo);
  }
  return saida;
}

export interface ConfigAndamento {
  situacoes_venda: number[];
  situacoes_conhecidas: SituacaoCv[];
  ref_precadastros: string | null;
  ref_reservas: string | null;
}

export interface DependenciasAndamento {
  ler: LerPagina;
  config: () => Promise<ConfigAndamento>;
  /** Simulações com pré-cadastro, exceto as canceladas. */
  simulacoes: () => Promise<SimulacaoComPre[]>;
  gravar: (atualizacoes: AtualizacaoAndamento[], consultadoEm: string) => Promise<void>;
  /** Marca como consultadas as simulações cujo pré-cadastro veio nesta leitura. */
  marcarConsultadas: (ids: string[], consultadoEm: string) => Promise<void>;
  gravarConfig: (c: Partial<ConfigAndamento> & { sincronizado_em: string; ultimo_erro: string | null }) => Promise<void>;
  agora?: () => Date;
}

export interface ResumoAndamento {
  precadastrosLidos: number;
  reservasLidas: number;
  simulacoesAtualizadas: number;
  novasVendas: number;
}

/**
 * Uma rodada completa. Lê primeiro tudo do CV; só depois grava. Se a leitura falhar, nada é
 * gravado além do erro (a última etapa conhecida fica como está) e a referência não anda.
 */
export async function sincronizarAndamento(dep: DependenciasAndamento): Promise<ResumoAndamento> {
  const agora = (dep.agora ?? (() => new Date()))().toISOString();
  const cfg = await dep.config();
  let pres: LinhaPreCadastroCv[];
  let reservas: LinhaReservaCv[];
  try {
    pres = await lerTudo<LinhaPreCadastroCv>(dep.ler, '/precadastros', cfg.ref_precadastros);
    reservas = await lerTudo<LinhaReservaCv>(dep.ler, '/reservas', cfg.ref_reservas);
  } catch (e) {
    await dep.gravarConfig({ sincronizado_em: agora, ultimo_erro: String((e as Error)?.message ?? e).slice(0, 500) });
    throw e;
  }

  const sims = await dep.simulacoes();
  const atualizacoes = calcularAndamento(sims, pres, reservas, cfg.situacoes_venda?.length ? cfg.situacoes_venda : [3]);
  const antes = new Map(sims.map((s) => [s.id, s]));
  const novasVendas = atualizacoes.filter((a) => a.cv_vendido_em && !antes.get(a.id)?.cv_vendido_em).length;
  if (atualizacoes.length) await dep.gravar(atualizacoes, agora);

  const lidos = new Set([...pres.map((p) => String(numero(p.idprecadastro))), ...reservas.map((r) => String(numero(r.idprecadastro)))]);
  const consultadas = sims.filter((s) => lidos.has(String(numero(s.precadastro))) && !atualizacoes.some((a) => a.id === s.id)).map((s) => s.id);
  if (consultadas.length) await dep.marcarConsultadas(consultadas, agora);

  await dep.gravarConfig({
    situacoes_conhecidas: juntarSituacoes(cfg.situacoes_conhecidas ?? [], reservas),
    ref_precadastros: novaReferencia(pres, cfg.ref_precadastros),
    ref_reservas: novaReferencia(reservas, cfg.ref_reservas),
    sincronizado_em: agora,
    ultimo_erro: null,
  });

  return { precadastrosLidos: pres.length, reservasLidas: reservas.length, simulacoesAtualizadas: atualizacoes.length, novasVendas };
}

/** Atualização pedida pela tela: 30 minutos após uma leitura boa, 3 após uma que falhou. */
export const INTERVALO_MINIMO_MS = 30 * 60 * 1000;
export const INTERVALO_APOS_FALHA_MS = 3 * 60 * 1000;

export function precisaAtualizar(sincronizadoEm: string | null | undefined, agora: Date = new Date(), ultimoErro: string | null = null): boolean {
  if (!sincronizadoEm) return true;
  const t = new Date(sincronizadoEm).getTime();
  return !Number.isFinite(t) || agora.getTime() - t >= (ultimoErro ? INTERVALO_APOS_FALHA_MS : INTERVALO_MINIMO_MS);
}
