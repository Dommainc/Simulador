import type { TipoVenda } from '@/lib/tiposDeVenda';

/**
 * Marcadores de assinatura: textos invisíveis (brancos, corpo mínimo) postos sobre a
 * linha de assinatura de cada cliente. O DocuSign procura o texto no PDF e coloca o
 * campo de assinatura da pessoa ali. O PDF e o envio usam as mesmas funções, para os
 * dois nunca divergirem na ordem nem na grafia.
 */
export const marcadorAssinatura = (n: number): string => `/assina_${n}/`;
export const marcadorTermo = (n: number): string => `/termo_${n}/`;

/** Quem assina, em ordem: o titular primeiro, os demais na ordem do cadastro. */
export function clientesParaAssinar<T extends { isMainProponent?: boolean }>(clientes: T[]): T[] {
  const titular = clientes.find((c) => c.isMainProponent) ?? clientes[0];
  if (!titular) return [];
  return [titular, ...clientes.filter((c) => c !== titular)];
}

export interface MarcadoresDoPdf {
  /** Um por cliente, na página de Observações (todas as variantes). */
  assinatura: string[];
  /** Um por cliente, no termo de ciência (só a Venda Futura). */
  termo: string[];
}

export function marcadoresDoPdf(quantidadeClientes: number, tipo: TipoVenda): MarcadoresDoPdf {
  const indices = Array.from({ length: quantidadeClientes }, (_, i) => i + 1);
  return {
    assinatura: indices.map(marcadorAssinatura),
    termo: tipo === 'futura' ? indices.map(marcadorTermo) : [],
  };
}
