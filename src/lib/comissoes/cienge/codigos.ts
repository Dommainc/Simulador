/**
 * Código numérico do Sienge digitado na tela: vazio = não informado (null); inteiro maior ou igual a `minimo`; qualquer outra coisa = NaN.
 * O padrão é maior que zero. O indexador (ex.: Real) usa `minimo = 0`, porque o Sienge tem indexador com código 0.
 */
export function lerCodigo(texto: string, minimo = 1): number | null {
  const t = texto.trim();
  if (t === "") return null;
  return /^\d+$/.test(t) && Number(t) >= minimo ? Number(t) : NaN;
}
