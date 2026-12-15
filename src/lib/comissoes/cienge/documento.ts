/** Tipo do título de comissão no Sienge: PRC (previsão de comissão) ou NF (título definitivo, o que recebe a baixa). */
export type TipoTitulo = "prc" | "nf";

/**
 * Número do documento do título no Sienge (até 20 caracteres): `OS2026-00003-<código do credor>` para a NF, e
 * `PRC2026-00003-<código do credor>` para a PRC. A NF mantém o formato dos títulos que já foram enviados.
 */
export function documentoDoTitulo(numeroOS: string, codigoSienge: number | string, tipo: TipoTitulo = "nf"): string {
  return `${numeroOS.replace(/^OS-/, tipo === "prc" ? "PRC" : "OS")}-${codigoSienge}`;
}

/** Limite do Sienge para o número do documento. */
export const LIMITE_NUMERO_DOCUMENTO = 20;

/** Número da PRC que corresponde a um título de NF (mesma OS e mesmo credor): OS2026-00003-101 vira PRC2026-00003-101. */
export const documentoPRCdaNF = (documentoNF: string): string => documentoNF.replace(/^OS/, "PRC");
