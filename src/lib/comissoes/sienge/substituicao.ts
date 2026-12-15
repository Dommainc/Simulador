import { banco as supabase, chamarComissoes } from "@/lib/comissoes/banco";
import { documentoPRCdaNF } from "@/lib/comissoes/cienge/documento";
import { lerParametros } from "@/lib/comissoes/config/repositorio";
import { listarOS } from "@/lib/comissoes/os/emissao";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { diaParaOS, listarDocumentosEnviados, prepararEnvioOS } from "./envioOS";
import { CHAVE_MODO_ROBO, idDoRegistro, modoDoRobo, novoPedido, podeTentarDeNovo, valoresParaTentarDeNovo, type ModoRobo, type PedidoSubstituicao } from "./filaSubstituicao";
import { titulosDaOS } from "./titulos";

const TABELA = "sienge_substituicoes";

export type ParaSubstituir = { documentoPRC: string; documentoNF: string; numeroOS: string; beneficiario: string; valorCentavos: number };

async function idDoTitulo(documento: string): Promise<number | null> {
  const { data, error } = await supabase.from("configuracoes").select("valor").eq("chave", `sienge_titulo_${documento}`).maybeSingle();
  if (error) throw error;
  return idDoRegistro((data as { valor?: string } | null)?.valor);
}

async function listarPedidos(): Promise<PedidoSubstituicao[]> {
  const { data, error } = await supabase.from(TABELA).select("*").order("criado_em", { ascending: false });
  if (error) throw error;
  return (data ?? []) as PedidoSubstituicao[];
}

export type Substituicoes = { pedidos: PedidoSubstituicao[]; modo: ModoRobo };

export async function listarSubstituicoes(): Promise<Substituicoes> {
  const [pedidos, parametros] = await Promise.all([listarPedidos(), lerParametros("sienge")]);
  return { pedidos, modo: modoDoRobo(parametros[CHAVE_MODO_ROBO]) };
}

/** Põe na fila a substituição da PRC pela NF. Uma PRC que já tem pedido (em qualquer estado) não ganha outro. */
export async function pedirSubstituicao(d: ParaSubstituir): Promise<boolean> {
  const { data, error } = await supabase.from(TABELA).select("id").eq("documento_prc", d.documentoPRC);
  if (error) throw error;
  if ((data ?? []).length > 0) return false;
  const [billIdPRC, billIdNF] = await Promise.all([idDoTitulo(d.documentoPRC), idDoTitulo(d.documentoNF)]);
  const { error: e } = await supabase.from(TABELA).insert(novoPedido({ ...d, billIdPRC, billIdNF }));
  if (e) throw e;
  return true;
}

/** Manda o robô executar este pedido agora, neste computador. Volta assim que ele começa. */
export async function substituirAgora(id: string): Promise<void> {
  await chamarComissoes("/substituir", { id });
}

/** Devolve à fila um pedido com erro (ou que só passou em teste seco), relendo os números dos títulos. */
export async function tentarDeNovo(p: PedidoSubstituicao): Promise<void> {
  if (!podeTentarDeNovo(p)) return;
  const [billIdPRC, billIdNF] = await Promise.all([idDoTitulo(p.documento_prc), idDoTitulo(p.documento_nf)]);
  const { error } = await supabase.from(TABELA).update(valoresParaTentarDeNovo(billIdPRC, billIdNF)).eq("id", p.id);
  if (error) throw error;
}

/** NF já criadas cuja PRC ainda não tem pedido de substituição (títulos criados antes da fila existir). */
export async function gerarPedidosPendentes(numeroOS?: string): Promise<number> {
  const [ordens, enviados, pedidos] = await Promise.all([listarOS({ tipo: "comissao" }), listarDocumentosEnviados(), listarPedidos()]);
  const comPedido = new Set(pedidos.map((p) => p.documento_prc));
  let criados = 0;
  for (const os of ordens) {
    if (os.status !== "gerada" || !os.snapshot) continue;
    if (numeroOS && os.numero !== numeroOS) continue;
    const faltam = titulosDaOS(enviados, os.numero).nf.filter((nf) => enviados.has(documentoPRCdaNF(nf)) && !comPedido.has(documentoPRCdaNF(nf)));
    if (faltam.length === 0) continue;
    const preparo = await prepararEnvioOS(os.snapshot as unknown as DadosOS, {
      numero: os.numero,
      reservaCv: os.venda_cv_id ?? "",
      diaPagamento: await diaParaOS(os.regra_id ?? null),
      hoje: new Date().toISOString().slice(0, 10),
      tipo: "nf",
    });
    for (const documentoNF of faltam) {
      const titulo = preparo.todos?.find((t) => t.documento === documentoNF);
      const criou = await pedirSubstituicao({
        documentoPRC: documentoPRCdaNF(documentoNF),
        documentoNF,
        numeroOS: os.numero,
        beneficiario: titulo?.nome ?? "",
        valorCentavos: titulo?.valorCentavos ?? 0,
      });
      if (criou) criados++;
    }
  }
  return criados;
}
