/**
 * Arredonda para inteiro, meio para cima, descartando o ruído de ponto flutuante
 * (ex.: 100.49999999999999 vira 100.5 antes de arredondar).
 */
function arredondar(x: number): number {
  return Math.round(Number(x.toFixed(6)));
}

export function paraCentavos(reais: number): number {
  return arredondar(reais * 100);
}

export function deCentavos(centavos: number): number {
  return centavos / 100;
}

/** Aplica um percentual em pontos (4.2 = 4,2%) sobre um valor em centavos. */
export function aplicarPercentual(baseCentavos: number, percentual: number): number {
  return arredondar((baseCentavos * percentual) / 100);
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatarBRL(centavos: number): string {
  return BRL.format(deCentavos(centavos));
}
