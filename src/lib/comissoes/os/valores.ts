import { chaveValor } from "./montar";

/** Valores editados à mão (centavos) por `papel:índice`. Funções puras para manter as chaves certas quando as pessoas mudam. */
export type ValoresEditados = Record<string, number>;

/** Sem os valores de um papel inteiro (o papel saiu da OS). */
export function semValoresDoPapel(v: ValoresEditados, papel: string): ValoresEditados {
  return Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith(`${papel}:`)));
}

/** Uma pessoa saiu do papel: some o valor dela e as que vinham depois sobem uma posição. */
export function reindexarAoRemover(v: ValoresEditados, papel: string, indice: number): ValoresEditados {
  const saida: ValoresEditados = {};
  for (const [k, valor] of Object.entries(v)) {
    const m = /^(.*):(\d+)$/.exec(k);
    if (!m || m[1] !== papel) {
      saida[k] = valor;
      continue;
    }
    const i = Number(m[2]);
    if (i === indice) continue;
    saida[chaveValor(papel, i > indice ? i - 1 : i)] = valor;
  }
  return saida;
}

/** Guarda (ou, com `null`, tira) o valor editado de uma pessoa. */
export function comValor(v: ValoresEditados, papel: string, indice: number, centavos: number | null): ValoresEditados {
  const chave = chaveValor(papel, indice);
  if (centavos === null) return Object.fromEntries(Object.entries(v).filter(([k]) => k !== chave));
  return { ...v, [chave]: Math.max(0, Math.round(centavos)) };
}
