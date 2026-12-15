import { documentoDoTitulo } from "@/lib/comissoes/cienge/documento";
import { PRC_LIGADA } from "./prc";

/** PRC e NF de uma OS, dentre os documentos já enviados ao Sienge (`OS2026-00003-…` é NF, `PRC2026-00003-…` é PRC). */
export function titulosDaOS(enviados: Iterable<string>, numeroOS: string): { prc: string[]; nf: string[] } {
  const prefixoPRC = documentoDoTitulo(numeroOS, "", "prc");
  const prefixoNF = documentoDoTitulo(numeroOS, "", "nf");
  const prc: string[] = [];
  const nf: string[] = [];
  for (const doc of enviados) {
    if (doc.startsWith(prefixoPRC)) prc.push(doc);
    else if (doc.startsWith(prefixoNF)) nf.push(doc);
  }
  return { prc, nf };
}

export type EtapaComissao = "prevista" | "pendente" | "paga";

/**
 * Etapa de uma comissão: prevista (PRC criada ou ainda por criar), pendente (título de NF criado, aguardando baixa) ou
 * paga (baixa do título de NF no Sienge). Só a NF decide pendente e paga.
 */
export function etapaDaLinha(e: { prc: boolean; nf: boolean; paga: boolean }): { etapa: EtapaComissao; andamento: string } {
  if (e.nf && e.paga) return { etapa: "paga", andamento: "Pago" };
  if (e.nf) return { etapa: "pendente", andamento: "NF criada, aguardando baixa" };
  return { etapa: "prevista", andamento: e.prc ? "PRC no Sienge, aguardando NF" : PRC_LIGADA ? "OS gerada, aguardando envio da PRC" : "OS gerada, aguardando a NF" };
}
