/** Dados para pagamento por PIX de um empreendimento: a chave é o CNPJ da SPE. */
export interface DadosPix {
  favorecido: string;
  cnpj: string;
  banco: string;
}

const soDigitos = (v: string) => v.replace(/\D/g, '');

/** CNPJ com máscara, aplicada também enquanto se digita: "38659633" → "38.659.633". */
export function formatarCnpj(valor: string): string {
  const d = soDigitos(valor).slice(0, 14);
  const partes = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 8)].filter(Boolean).join('.');
  let s = partes;
  if (d.length > 8) s += `/${d.slice(8, 12)}`;
  if (d.length > 12) s += `-${d.slice(12)}`;
  return s;
}

/** CNPJ com os 14 dígitos. */
export function cnpjCompleto(valor: string): boolean {
  return soDigitos(valor).length === 14;
}

/**
 * Dados de PIX de uma linha de `empreendimentos`. Sem chave, não há PIX (null):
 * o PDF não mostra a linha em vez de mostrar campos vazios.
 */
export function dadosPixDe(
  row: { spe_nome?: string | null; pix_cnpj?: string | null; pix_banco?: string | null } | null | undefined,
): DadosPix | null {
  const cnpj = row?.pix_cnpj?.trim();
  if (!cnpj) return null;
  return {
    favorecido: row?.spe_nome?.trim() || '',
    cnpj: formatarCnpj(cnpj),
    banco: row?.pix_banco?.trim() || '',
  };
}
