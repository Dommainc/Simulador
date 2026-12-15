import type { ProSolutoFlowRow } from '@/lib/proSolutoCalculations';

/** Mês → valor da entrada digitado pelo aprovador. Meses fora do mapa mantêm o valor salvo. */
export type EntradasPorMes = Record<number, number>;

const centavos = (v: number) => Math.round(v * 100) / 100;

/** Valor da entrada de uma linha: o digitado, se houver; senão, o salvo. */
export function entradaDaLinha(row: ProSolutoFlowRow, entradas: EntradasPorMes): number {
  return entradas[row.month] ?? row.proSolutoPayment ?? 0;
}

/** Soma de todas as entradas do fluxo, já com os valores digitados. */
export function somaEntradas(flow: ProSolutoFlowRow[], entradas: EntradasPorMes): number {
  return centavos(flow.reduce((soma, row) => soma + entradaDaLinha(row, entradas), 0));
}

/**
 * Quanto ainda falta distribuir do pró-soluto total (o "absoluto").
 * Zero quer dizer que as entradas fecham o total; negativo, que passaram dele.
 */
export function saldoDoProSoluto(total: number, flow: ProSolutoFlowRow[], entradas: EntradasPorMes): number {
  return centavos(total - somaEntradas(flow, entradas));
}

/**
 * Devolve o fluxo com as entradas digitadas aplicadas. Só mexe nos meses que mudaram.
 * O total da linha acompanha a diferença: o que era taxa de obra ou prestação continua igual.
 */
export function aplicarEntradas(flow: ProSolutoFlowRow[], entradas: EntradasPorMes): ProSolutoFlowRow[] {
  return flow.map((row) => {
    const novo = entradas[row.month];
    if (novo === undefined) return row;
    const antigo = row.proSolutoPayment ?? 0;
    if (centavos(novo) === centavos(antigo)) return row;
    const valor = centavos(novo);
    const total = typeof row.total === 'number' ? centavos(row.total - antigo + valor) : centavos(valor + (row.constructionFee ?? 0));
    return { ...row, proSolutoPayment: valor, total };
  });
}
