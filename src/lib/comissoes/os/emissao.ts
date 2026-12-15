import { banco as supabase } from "@/lib/comissoes/banco";
import type { Json, LinhaOrdemServico } from "@/lib/comissoes/tiposBanco";
import type { TipoRegra } from "@/lib/comissoes/motor/tipos";
import type { DadosOS } from "./tipos";

export type OrdemServico = LinhaOrdemServico;

const BUCKET = "os-pdfs";

/** OS ainda válida (não cancelada) para a venda e o tipo, se houver. */
export async function buscarOSAtiva(vendaChave: string, tipo: TipoRegra): Promise<OrdemServico | null> {
  const { data, error } = await supabase
    .from("ordens_servico")
    .select("*")
    .eq("venda_chave", vendaChave)
    .eq("tipo", tipo)
    .eq("status", "gerada")
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Grava a OS e recebe o número. Erro 23505 = já existe OS gerada para a venda e o tipo. */
export async function emitirOS(dados: DadosOS, regraId: string | null, vendaCvId: string | null = null): Promise<OrdemServico> {
  const { data, error } = await supabase.rpc("emitir_os", {
    p_tipo: dados.tipo,
    p_venda_chave: dados.vendaChave,
    p_venda_cv_id: vendaCvId,
    p_regra_id: regraId,
    p_snapshot: dados as unknown as Json,
  });
  if (error) throw error;
  return data;
}

export async function cancelarOS(id: string, motivo: string): Promise<OrdemServico> {
  const { data, error } = await supabase.rpc("cancelar_os", { p_id: id, p_motivo: motivo });
  if (error) throw error;
  return data;
}

/** Caminho do PDF no Storage: os-pdfs/AAAA/OS-AAAA-NNNNN.pdf */
export function caminhoPDF(numero: string): string {
  const ano = /OS-(\d{4})-/.exec(numero)?.[1] ?? "sem-ano";
  return `${ano}/${numero}.pdf`;
}

/** Envia o PDF ao Storage e marca a OS como salva. */
export async function enviarPDF(os: Pick<OrdemServico, "id" | "numero">, arquivo: Blob): Promise<void> {
  const caminho = caminhoPDF(os.numero);
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, arquivo, { contentType: "application/pdf", upsert: false });
  // Um reenvio pode encontrar o arquivo já lá (o envio anterior subiu mas a marcação falhou): seguir e marcar.
  if (error && !/exists|duplicate/i.test(error.message)) throw error;
  const { error: erroMarca } = await supabase.rpc("marcar_pdf_salvo", { p_id: os.id, p_path: caminho });
  if (erroMarca) throw erroMarca;
}

export async function baixarPDFSalvo(caminho: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET).download(caminho);
  if (error) throw error;
  return data;
}

export type FiltroHistorico = { tipo?: TipoRegra; de?: string; ate?: string };

export async function listarOS(filtro: FiltroHistorico = {}): Promise<OrdemServico[]> {
  let q = supabase.from("ordens_servico").select("*").order("criado_em", { ascending: false }).limit(500);
  if (filtro.tipo) q = q.eq("tipo", filtro.tipo);
  if (filtro.de) q = q.gte("criado_em", `${filtro.de}T00:00:00-03:00`);
  if (filtro.ate) q = q.lte("criado_em", `${filtro.ate}T23:59:59-03:00`);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}
