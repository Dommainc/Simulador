/**
 * Canal de venda pela imobiliária do corretor no CV.
 *
 * HOUSE é a imobiliária da própria Domma (MAD): o campo Imobiliária vem
 * preenchido e travado. As demais são IMOB: o campo vira lista com busca.
 */

/** Imobiliárias HOUSE, pelo nome no CV. */
export const IMOBILIARIAS_HOUSE = ['MAD'];

const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();

/** A imobiliária é HOUSE quando o nome é "MAD" ou começa com "MAD " (ex.: "MAD Imóveis"). */
export function ehHouse(nome: string | null | undefined): boolean {
  const n = normalizar(nome ?? '');
  if (!n) return false;
  return IMOBILIARIAS_HOUSE.some((h) => n === h || n.startsWith(`${h} `));
}

export type CanalImobiliaria = 'house' | 'imob' | null;

/** null quando o CV não informou a imobiliária do corretor. */
export function canalDaImobiliaria(nome: string | null | undefined): CanalImobiliaria {
  if (!normalizar(nome ?? '')) return null;
  return ehHouse(nome) ? 'house' : 'imob';
}
