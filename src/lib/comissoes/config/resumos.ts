import type { Canal } from "@/lib/comissoes/motor/tipos";
import { comPadroes } from "./definicoes";

export type Pagadora = "spe" | "mad";
export const ROTULO_PAGADORA: Record<Pagadora, string> = { spe: "SPE do empreendimento", mad: "MAD" };

/** Empresa que paga o título do canal, segundo os parâmetros do Sienge (ou os padrões). */
export function pagadoraDoCanal(canal: Canal, parametrosSienge: Record<string, string | undefined> = {}): Pagadora {
  const v = comPadroes("sienge", parametrosSienge);
  return (canal === "imob" ? v.sienge_pagadora_imob : v.sienge_pagadora_house) as Pagadora;
}
