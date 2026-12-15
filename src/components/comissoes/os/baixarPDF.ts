import { createElement, type ReactElement } from "react";
import { pdf, type DocumentProps } from "@react-pdf/renderer";
import { rotuloCurto } from "@/lib/comissoes/os/chave";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { OSDocumento } from "./OSDocumento";
import logoDomma from "@/assets/comissoes/logo-os.jpg";
import { registrarFontesPDF } from "./fontes";

/** Gera o PDF da OS no navegador e devolve o arquivo. */
export async function gerarArquivoPDF(dados: DadosOS, numero?: string): Promise<Blob> {
  const fontes = registrarFontesPDF();
  // OSDocumento devolve um <Document>; o tipo do react-pdf espera o elemento Document diretamente.
  const documento = createElement(OSDocumento, { dados, numero, fontes, logo: logoDomma }) as unknown as ReactElement<DocumentProps>;
  return pdf(documento).toBlob();
}

/** Dispara o download de um arquivo no navegador. */
export function baixarArquivo(arquivo: Blob, nome: string): void {
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nome do arquivo no padrão das OS manuais: "Empreendimento_Bl X_Uni Y_Tipo.pdf". */
export function nomeArquivoOS(dados: DadosOS, numero?: string): string {
  const v = dados.venda;
  const partes = [numero, v.empreendimento.valor, rotuloCurto("Bl", v.bloco.valor), rotuloCurto("Un", v.unidade.valor), dados.tipo === "premio" ? "Premio" : "Comissao"];
  return `${partes.filter(Boolean).join("_").replace(/[\\/:*?"<>|]/g, "-")}.pdf`;
}
