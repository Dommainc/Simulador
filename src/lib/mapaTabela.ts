import type { MapaEmpreendimento, MapaUnidade, UnidadeStatus } from '@/types/mapa';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';
import type { DetalheUnidade } from '@/lib/mapaDetalhes';

/**
 * Unidade do mapa com os dados que a Tabela de Valores (PDF) mostra.
 */
export interface UnidadeCompleta {
  bloco: string;
  unidade: string;
  status: UnidadeStatus;
  pavimento: string | null;
  tipologia: string | null;
  areaPrivativa: number | null;
  areaComum: number | null;
  areaTotal: number | null;
  /** Texto de vagas do CV ("S/ VAGA", "2 vagas"); sem ele, o número do banco local ou do mapa. */
  vagas: string | null;
  valorVenda: number | null;
  valorAvaliacao: number | null;
  /** Valor de venda ÷ área privativa; null quando falta um dos dois. */
  valorM2: number | null;
}

const CAMPOS_PAVIMENTO = ['pavimento', 'andar', 'numero_andar', 'andar_unidade', 'pavimento_unidade'];

/**
 * Pavimento da unidade: o do CV CRM quando vier; senão, calculado pelo número
 * (tudo menos os 2 últimos dígitos): 101 → 1º, 1203 → 12º, abaixo de 100 → Térreo.
 */
export function pavimentoDaUnidade(unidade: string, raw?: any): string | null {
  for (const campo of CAMPOS_PAVIMENTO) {
    const v = raw?.[campo];
    if (v == null || String(v).trim() === '') continue;
    const s = String(v).trim();
    const n = Number(s.replace(',', '.'));
    if (Number.isInteger(n)) return n <= 0 ? 'Térreo' : `${n}º`;
    return s;
  }
  const digitos = String(unidade ?? '').replace(/\D/g, '');
  if (!digitos) return null;
  const andar = Math.floor(Number(digitos) / 100);
  return andar === 0 ? 'Térreo' : `${andar}º`;
}

const numOuNull = (...vs: (number | null | undefined)[]) => {
  for (const v of vs) if (v != null && !Number.isNaN(v) && v > 0) return v;
  return null;
};

/** Detalhes do CV CRM (buscados ao exportar), por id da unidade. Têm prioridade sobre os demais. */
export type DetalhesPorId = Record<string, DetalheUnidade>;

function completar(u: MapaUnidade, valores: ValoresMap, detalhes?: DetalhesPorId): UnidadeCompleta {
  const v = valores[`${u.bloco}::${u.unidade}`];
  const d = u.id != null ? detalhes?.[String(u.id)] : undefined;
  const areaPrivativa = numOuNull(d?.areaPrivativa, v?.area_privativa, u.area_privativa);
  const areaComum = numOuNull(d?.areaComum, u.area_comum);
  const areaTotal = numOuNull(d?.areaTotal, v?.area_total, u.area_total);
  const vagasNumero = v?.vagas ?? u.vagas;
  const vagas = d?.vagas || (vagasNumero != null && !Number.isNaN(vagasNumero) ? String(vagasNumero) : null);
  const valorVenda = v?.valor_venda ?? null;
  return {
    bloco: u.bloco,
    unidade: u.unidade,
    status: u.status,
    pavimento: d?.pavimento || pavimentoDaUnidade(u.unidade, u.raw),
    tipologia: d?.tipologia || v?.tipo || u.tipo || null,
    areaPrivativa,
    areaComum,
    areaTotal,
    vagas,
    valorVenda,
    valorAvaliacao: v?.valor_avaliacao ?? null,
    valorM2: valorVenda != null && areaPrivativa ? valorVenda / areaPrivativa : null,
  };
}

/** Todas as unidades do mapa, em ordem de bloco e unidade, com valores e atributos. */
export function unidadesDoMapa(
  mapa: MapaEmpreendimento | null | undefined,
  valores: ValoresMap,
  detalhes?: DetalhesPorId,
): UnidadeCompleta[] {
  const lista = (mapa?.blocos ?? []).flatMap((b) => b.unidades.map((u) => completar(u, valores, detalhes)));
  return lista.sort((a, b) =>
    a.bloco.localeCompare(b.bloco, 'pt-BR', { numeric: true }) ||
    a.unidade.localeCompare(b.unidade, 'pt-BR', { numeric: true }),
  );
}

/** Totais por status de uma lista (para o resumo do PDF). */
export function totaisPorStatus(lista: UnidadeCompleta[]): Record<UnidadeStatus, number> & { total: number } {
  const t = { disponivel: 0, reservada: 0, vendida: 0, bloqueada: 0, em_processo: 0, desconhecido: 0, total: 0 };
  for (const u of lista) { t[u.status]++; t.total++; }
  return t;
}
