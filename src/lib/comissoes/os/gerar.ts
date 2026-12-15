import type { OrdemServico } from "./emissao";
import type { DadosOS } from "./tipos";

/** Dependências da geração (o banco, o Storage e o PDF), injetadas para testar sem rede. */
export type DepsGeracao = {
  cancelar: (id: string, motivo: string) => Promise<unknown>;
  emitir: (dados: DadosOS, regraId: string | null) => Promise<OrdemServico>;
  gerarPDF: (dados: DadosOS, numero: string) => Promise<Blob>;
  enviar: (os: OrdemServico, arquivo: Blob) => Promise<void>;
  baixar: (arquivo: Blob, nome: string) => void;
  nomeArquivo: (dados: DadosOS, numero: string) => string;
};

export type PedidoGeracao = {
  dados: DadosOS;
  regraId: string | null;
  /** OS anterior da mesma venda e tipo, a cancelar antes de emitir a nova. */
  substituir?: { id: string; motivo: string };
};

export type ResultadoGeracao = { os: OrdemServico; pdfSalvo: boolean; erroEnvio?: unknown };

/**
 * Emite a OS (número + snapshot), gera o PDF com o número, baixa o arquivo e envia ao Storage.
 * Se o envio falhar, a OS continua válida: o download já aconteceu e o histórico permite reenviar.
 */
export async function gerarOS(deps: DepsGeracao, pedido: PedidoGeracao): Promise<ResultadoGeracao> {
  if (pedido.substituir) await deps.cancelar(pedido.substituir.id, pedido.substituir.motivo);

  const os = await deps.emitir(pedido.dados, pedido.regraId);
  const arquivo = await deps.gerarPDF(pedido.dados, os.numero);
  deps.baixar(arquivo, deps.nomeArquivo(pedido.dados, os.numero));

  try {
    await deps.enviar(os, arquivo);
    return { os: { ...os, pdf_salvo: true }, pdfSalvo: true };
  } catch (erroEnvio) {
    return { os, pdfSalvo: false, erroEnvio };
  }
}
