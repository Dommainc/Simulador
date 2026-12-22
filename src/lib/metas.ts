import { supabase } from '@/integrations/supabase/client';

/** Uma linha de metas_do_mes: meta e atingido de um gerente no mês. Valores em centavos. */
export interface MetaDoGerente {
  gerente_user_id: string;
  gerente_nome: string;
  vgv_meta_centavos: number;
  qtd_meta: number;
  vgv_atingido_centavos: number;
  qtd_atingida: number;
  pct_vgv: number | null;
  pct_qtd: number | null;
}

/** "2026-12-01": o mês de uma data (no horário de Brasília). */
export function primeiroDoMes(d: Date = new Date()): string {
  const [dia, mes, ano] = d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/');
  void dia;
  return `${ano}-${mes}-01`;
}

/** "2026-12-01" → "dezembro de 2026". */
export function nomeDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  if (!a || !m) return mes;
  return new Date(Date.UTC(a, m - 1, 15)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Os últimos `n` meses, do atual para trás ("2026-12-01", "2026-11-01", ...). */
export function mesesRecentes(n = 12, hoje: Date = new Date()): string[] {
  const [a, m] = primeiroDoMes(hoje).split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
  });
}

/** Percentual atingido (0 quando não há meta), e a largura da barra (0 a 100). */
export function percentual(atingido: number, meta: number): { pct: number | null; barra: number } {
  if (!(meta > 0)) return { pct: null, barra: 0 };
  const pct = Math.round((1000 * atingido) / meta) / 10;
  return { pct, barra: Math.max(0, Math.min(100, pct)) };
}

/** Reais digitados (número) → centavos inteiros, nunca negativos. */
export const paraCentavos = (reais: number) => Math.max(0, Math.round((Number(reais) || 0) * 100));

/** Normaliza o que a função do banco devolve (números podem vir como texto). */
export function normalizarMetas(linhas: unknown): MetaDoGerente[] {
  if (!Array.isArray(linhas)) return [];
  const n = (v: unknown) => Number(v) || 0;
  const p = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  return linhas.map((l: Record<string, unknown>) => ({
    gerente_user_id: String(l.gerente_user_id ?? ''),
    gerente_nome: String(l.gerente_nome ?? ''),
    vgv_meta_centavos: n(l.vgv_meta_centavos),
    qtd_meta: n(l.qtd_meta),
    vgv_atingido_centavos: n(l.vgv_atingido_centavos),
    qtd_atingida: n(l.qtd_atingida),
    pct_vgv: p(l.pct_vgv),
    pct_qtd: p(l.pct_qtd),
  }));
}

/**
 * Metas do mês. Devolve null se o banco ainda não tem a função (migração não aplicada) ou se
 * a leitura falhar: a tela só esconde o painel.
 */
export async function buscarMetas(mes: string): Promise<MetaDoGerente[] | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await supabase.rpc('metas_do_mes' as any, { p_mes: mes });
  if (error) return null;
  return normalizarMetas(data);
}

export async function salvarMeta(gerenteUserId: string, mes: string, vgvCentavos: number, qtd: number): Promise<string | null> {
  const { error } = await supabase
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .from('metas_gerente' as any)
    .upsert({ gerente_user_id: gerenteUserId, mes, vgv_meta_centavos: Math.max(0, Math.round(vgvCentavos)), qtd_meta: Math.max(0, Math.round(qtd)) });
  return error ? error.message : null;
}
