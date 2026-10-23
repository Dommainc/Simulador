import { supabase } from '@/integrations/supabase/client';

/** Dados de uma unidade que só o detalhe do CV CRM traz (a lista do mapa não manda). */
export interface DetalheUnidade {
  areaPrivativa: number | null;
  areaComum: number | null;
  areaTotal: number | null;
  /** Texto do CV como está ("S/ VAGA", "2 vagas"), igual ao modal da unidade. */
  vagas: string | null;
  tipologia: string | null;
}

/** Número em texto brasileiro ou simples: "44,37", "44.37", "1.044,37", "2 vagas" → número; vazio → null. */
export function parseNumeroBR(v: unknown): number | null {
  if (v == null || v === '' || v === false) return null;
  const achado = String(v).match(/\d[\d.,]*/);
  if (!achado) return null;
  let t = achado[0].replace(/[.,]+$/, '');
  if (t.includes('.') && t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (t.includes(',')) t = t.replace(',', '.');
  const n = parseFloat(t);
  return Number.isNaN(n) ? null : n;
}

const textoOuNull = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s && s !== '0' ? s : null;
};

/**
 * Converte a resposta de uma unidade (`cv-crm-unidade`) para os campos usados na
 * tabela. Não lê o "pavimento" que o CV manda: esse campo veio com valores sem
 * relação com o andar real — o andar é sempre calculado do número da unidade
 * (ver pavimentoDaUnidade em mapaTabela.ts).
 */
export function lerDetalhe(raw: any): DetalheUnidade {
  const positivo = (v: unknown) => {
    const n = parseNumeroBR(v);
    return n != null && n > 0 ? n : null;
  };
  return {
    areaPrivativa: positivo(raw?.area_privativa),
    areaComum: positivo(raw?.area_comum),
    areaTotal: positivo(raw?.area_total),
    vagas: String(raw?.vagas_garagem ?? '').trim() || null,
    tipologia: textoOuNull(raw?.tipologia),
  };
}

export function emLotes<T>(lista: T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

const TAMANHO_LOTE = 50;
const LOTES_EM_PARALELO = 3;

/**
 * Busca no CV CRM, de uma vez, os detalhes das unidades (área privativa, vagas,
 * tipologia, pavimento). Chamada no clique de "Exportar PDF", para a tabela sair
 * com o dado atual do CV. Unidade que falhar não impede as demais: volta em `falhas`.
 */
export async function buscarDetalhesUnidades(
  idEmpreendimento: string,
  idsUnidade: (string | number)[],
): Promise<{ detalhes: Record<string, DetalheUnidade>; falhas: number }> {
  const ids = [...new Set(idsUnidade.map(String))];
  const detalhes: Record<string, DetalheUnidade> = {};
  let falhas = 0;
  if (ids.length === 0) return { detalhes, falhas };

  const { data: { session } } = await supabase.auth.getSession();
  const headers = session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};

  const buscarLote = async (lote: string[]) => {
    try {
      const { data, error } = await supabase.functions.invoke('cv-crm-unidade', {
        body: { idEmpreendimento, idsUnidade: lote },
        headers,
      });
      if (error || !data?.unidades) throw error ?? new Error('resposta sem unidades');
      for (const id of lote) {
        const u = data.unidades[id];
        if (u) detalhes[id] = lerDetalhe(u);
        else falhas++;
      }
    } catch {
      falhas += lote.length;
    }
  };

  const lotes = emLotes(ids, TAMANHO_LOTE);
  for (let i = 0; i < lotes.length; i += LOTES_EM_PARALELO) {
    await Promise.all(lotes.slice(i, i + LOTES_EM_PARALELO).map(buscarLote));
  }
  return { detalhes, falhas };
}
