import type { MapaEmpreendimento, UnidadeStatus } from '@/types/mapa';
import type { UnidadeCompleta } from '@/lib/mapaTabela';

/**
 * Filtros do Mapa de Disponibilidade. Lista vazia = sem filtro naquele campo;
 * dentro de um campo vale qualquer um dos marcados, e entre campos valem todos.
 */
export interface FiltrosMapa {
  status: UnidadeStatus[];
  blocos: string[];
  andares: string[];
  tipologias: string[];
  vagas: string[];
  valorMin: number | null;
  valorMax: number | null;
}

export const FILTROS_MAPA_VAZIOS: FiltrosMapa = {
  status: [], blocos: [], andares: [], tipologias: [], vagas: [], valorMin: null, valorMax: null,
};

/** Rótulo usado no filtro para a unidade sem o dado (tipologia ou vagas). */
export const SEM_INFORMACAO = 'Sem informação';

export const chaveUnidade = (u: { bloco: string; unidade: string }) => `${u.bloco}::${u.unidade}`;

export function contarFiltrosMapa(f: FiltrosMapa): number {
  return [f.status, f.blocos, f.andares, f.tipologias, f.vagas].filter((l) => l.length > 0).length
    + (f.valorMin != null || f.valorMax != null ? 1 : 0);
}

const porNumero = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });

/** Térreo primeiro, depois 1º, 2º... em ordem numérica. */
function porAndar(a: string, b: string) {
  if (a === b) return 0;
  if (a === 'Térreo') return -1;
  if (b === 'Térreo') return 1;
  return porNumero(a, b);
}

const distintos = (valores: (string | null)[], ordem: (a: string, b: string) => number) => {
  const vistos = [...new Set(valores.map((v) => v ?? SEM_INFORMACAO))];
  // "Sem informação" sempre por último.
  return vistos.sort((a, b) => (a === SEM_INFORMACAO ? 1 : b === SEM_INFORMACAO ? -1 : ordem(a, b)));
};

/** Opções de cada filtro, tiradas das unidades do empreendimento. */
export function opcoesDosFiltros(lista: UnidadeCompleta[]) {
  return {
    blocos: distintos(lista.map((u) => u.bloco), porNumero),
    andares: distintos(lista.map((u) => u.pavimento), porAndar),
    tipologias: distintos(lista.map((u) => u.tipologia), porNumero),
    vagas: distintos(lista.map((u) => u.vagas), porNumero),
  };
}

const marcado = (lista: string[], valor: string | null) =>
  lista.length === 0 || lista.includes(valor ?? SEM_INFORMACAO);

export function unidadePassa(u: UnidadeCompleta, f: FiltrosMapa): boolean {
  if (f.status.length > 0 && !f.status.includes(u.status)) return false;
  if (!marcado(f.blocos, u.bloco)) return false;
  if (!marcado(f.andares, u.pavimento)) return false;
  if (!marcado(f.tipologias, u.tipologia)) return false;
  if (!marcado(f.vagas, u.vagas)) return false;
  if (f.valorMin != null || f.valorMax != null) {
    // Com faixa preenchida, unidade sem valor importado fica de fora.
    if (u.valorVenda == null) return false;
    if (f.valorMin != null && u.valorVenda < f.valorMin) return false;
    if (f.valorMax != null && u.valorVenda > f.valorMax) return false;
  }
  return true;
}

/** Unidades que passam nos filtros, na ordem recebida. */
export function filtrarUnidades(lista: UnidadeCompleta[], f: FiltrosMapa): UnidadeCompleta[] {
  return lista.filter((u) => unidadePassa(u, f));
}

/**
 * O mapa só com as unidades filtradas: bloco sem nenhuma unidade some. Os totais
 * gerais (`totais`) continuam os do empreendimento inteiro.
 */
export function filtrarMapa(mapa: MapaEmpreendimento, passam: UnidadeCompleta[]): MapaEmpreendimento {
  const chaves = new Set(passam.map(chaveUnidade));
  return {
    ...mapa,
    blocos: mapa.blocos
      .map((b) => ({ ...b, unidades: b.unidades.filter((u) => chaves.has(chaveUnidade(u))) }))
      .filter((b) => b.unidades.length > 0),
  };
}
