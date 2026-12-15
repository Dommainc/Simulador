import { banco as supabase } from "@/lib/comissoes/banco";
import { baixarPDFSalvo, caminhoPDF } from "@/lib/comissoes/os/emissao";

export type ResultadoAnexo = { ok: boolean; mensagem: string };

const chaveAnexo = (documento: string) => `sienge_anexo_${documento}`;

/** Número da OS a partir do número do documento do título (PRC2026-00003-101 → OS-2026-00003). */
export function numeroDaOSdoDocumento(documento: string): string | null {
  const m = /^(?:PRC|OS)(\d{4})-(\d{5})/.exec(documento);
  return m ? `OS-${m[1]}-${m[2]}` : null;
}

/** Conteúdo do arquivo em base64 (FileReader, que funciona no navegador e no ambiente de testes). */
function blobParaBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(",")[1] ?? "");
    leitor.onerror = () => reject(leitor.error ?? new Error("não consegui ler o arquivo"));
    leitor.readAsDataURL(blob);
  });
}

/**
 * Anexa o PDF salvo da OS ao título criado no Sienge (POST /bills/{id}/attachments). Não reanexa: se já foi
 * anexado antes, só informa. Não lança erro: quem chama decide o que mostrar.
 */
export async function anexarOSNoTitulo(billId: number, numeroOS: string, documento: string): Promise<ResultadoAnexo> {
  const { data: ja, error: erroConsulta } = await supabase.from("configuracoes").select("chave").eq("chave", chaveAnexo(documento)).maybeSingle();
  if (erroConsulta) return { ok: false, mensagem: "Não consegui conferir se o anexo já foi enviado." };
  if (ja) return { ok: true, mensagem: "anexo da OS já estava no título." };

  let base64: string;
  try {
    base64 = await blobParaBase64(await baixarPDFSalvo(caminhoPDF(numeroOS)));
  } catch (e) {
    return { ok: false, mensagem: `não achei o PDF da ${numeroOS} salvo (${e instanceof Error ? e.message : "erro"}).` };
  }

  const { data, error } = await supabase.functions.invoke("sienge-proxy", {
    body: { recurso: "anexarTitulo", billId, descricao: `Ordem de serviço ${numeroOS}`, nomeArquivo: `${numeroOS}.pdf`, tipo: "application/pdf", base64 },
  });
  const status = Number((data as { status?: unknown } | null)?.status ?? 0);
  if (!error && status >= 200 && status < 300) {
    const { error: erroGravar } = await supabase.from("configuracoes").upsert({ chave: chaveAnexo(documento), valor: JSON.stringify({ anexadoEm: new Date().toISOString(), billId }) });
    if (erroGravar) return { ok: true, mensagem: "anexo enviado, mas não consegui registrar aqui: não reenvie." };
    return { ok: true, mensagem: "anexo da OS enviado ao título." };
  }
  const corpo = (data as { resposta?: { message?: string } | string | null; mensagem?: string } | null) ?? null;
  const motivo = corpo?.mensagem ?? (typeof corpo?.resposta === "object" ? corpo?.resposta?.message : corpo?.resposta) ?? "sem resposta do servidor";
  return { ok: false, mensagem: `o Sienge recusou o anexo (HTTP ${status || "sem resposta"}): ${motivo}`.slice(0, 1000) };
}
