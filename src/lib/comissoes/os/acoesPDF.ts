import { baixarPDFSalvo, enviarPDF, type OrdemServico } from "./emissao";
import type { DadosOS } from "./tipos";

/**
 * Ações do PDF de uma OS gerada, usadas na lista de registros e no registro: abrir, baixar e reenviar ao histórico.
 * Sem PDF salvo, o arquivo é regerado a partir do snapshot gravado (os mesmos dados que foram impressos).
 */
const snapshot = (os: OrdemServico) => os.snapshot as unknown as DadosOS;

async function pdfDoSnapshot(os: OrdemServico) {
  const mod = await import("@/components/comissoes/os/baixarPDF");
  return mod.gerarArquivoPDF(snapshot(os), os.numero);
}

const arquivoDaOS = async (os: OrdemServico) => (os.pdf_salvo && os.pdf_path ? baixarPDFSalvo(os.pdf_path) : pdfDoSnapshot(os));

/** Abre o PDF numa aba nova. A aba é aberta já no clique, para o navegador não bloquear o pop-up. */
export async function abrirPDF(os: OrdemServico): Promise<void> {
  const janela = window.open("", "_blank");
  try {
    const url = URL.createObjectURL(await arquivoDaOS(os));
    if (janela) janela.location.href = url;
    else window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    janela?.close();
    throw e;
  }
}

export async function baixarPDF(os: OrdemServico): Promise<void> {
  const mod = await import("@/components/comissoes/os/baixarPDF");
  mod.baixarArquivo(await arquivoDaOS(os), mod.nomeArquivoOS(snapshot(os), os.numero));
}

export async function reenviarPDF(os: OrdemServico): Promise<void> {
  await enviarPDF(os, await pdfDoSnapshot(os));
}
