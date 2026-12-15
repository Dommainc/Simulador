import { documentoPRCdaNF } from "@/lib/comissoes/cienge/documento";
import type { EnvioPlanejado } from "@/lib/comissoes/cienge/tipos";
import { listarOS } from "@/lib/comissoes/os/emissao";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { diaParaOS, enviarTituloSienge, listarDocumentosEnviados, prepararEnvioOS, type ResultadoTitulo } from "./envioOS";
import { pedirSubstituicao } from "./substituicao";
import { titulosDaOS } from "./titulos";

/** Uma NF a criar: o título definitivo de um beneficiário cuja PRC já está no Sienge. */
export type LinhaLoteNF = {
  /** Número do documento da NF; identifica a linha. */
  chave: string;
  documentoPRC: string;
  numeroOS: string;
  empreendimento: string;
  unidade: string;
  beneficiario: string;
  papel: string;
  empresa: "MAD" | "SPE";
  valorCentavos: number;
  vencimento: string;
  planejado: EnvioPlanejado;
};

export type PendentesNF = { linhas: LinhaLoteNF[]; bloqueios: { numeroOS: string; mensagens: string[] }[] };

const hojeISO = () => new Date().toISOString().slice(0, 10);

/**
 * NF que ainda faltam criar: das OS geradas que já têm PRC enviada, os beneficiários cuja PRC está no Sienge e cuja NF ainda
 * não foi criada. O que impede a criação (código do credor, empresa, centro de custo) vem em `bloqueios`, por OS.
 */
export async function listarPendentesNF(): Promise<PendentesNF> {
  const [ordens, enviados] = await Promise.all([listarOS({ tipo: "comissao" }), listarDocumentosEnviados()]);
  const linhas: LinhaLoteNF[] = [];
  const bloqueios: PendentesNF["bloqueios"] = [];

  for (const os of ordens) {
    if (os.status !== "gerada" || !os.snapshot) continue;
    if (titulosDaOS(enviados, os.numero).prc.length === 0) continue;
    const snapshot = os.snapshot as unknown as DadosOS;
    const dia = await diaParaOS(os.regra_id ?? null);
    const preparo = await prepararEnvioOS(snapshot, { numero: os.numero, reservaCv: os.venda_cv_id ?? "", diaPagamento: dia, hoje: hojeISO(), tipo: "nf" });

    for (const t of preparo.titulos) {
      const p = t.payload as { documentNumber?: string; totalInvoiceAmount?: number; dueDate?: string };
      const chave = String(p.documentNumber ?? "");
      const documentoPRC = documentoPRCdaNF(chave);
      if (!enviados.has(documentoPRC)) continue; // este beneficiário ainda não tem PRC
      linhas.push({
        chave,
        documentoPRC,
        numeroOS: os.numero,
        empreendimento: snapshot.venda?.empreendimento?.valor ?? "",
        unidade: [snapshot.venda?.bloco?.valor, snapshot.venda?.unidade?.valor].filter(Boolean).join(" · "),
        beneficiario: t.credores[0]?.nome ?? "",
        papel: t.credores[0]?.rotulo ?? "",
        empresa: t.empresaPagadora.tipo,
        valorCentavos: t.credores[0]?.valorCentavos ?? Math.round((p.totalInvoiceAmount ?? 0) * 100),
        vencimento: p.dueDate ?? preparo.vencimento,
        planejado: t,
      });
    }
    if (preparo.bloqueios.length > 0) bloqueios.push({ numeroOS: os.numero, mensagens: preparo.bloqueios });
  }
  return { linhas, bloqueios };
}

export type ResultadoLinhaNF = ResultadoTitulo & { chave: string };

/**
 * Cria no Sienge as NF das linhas informadas, uma por beneficiário, em sequência. Uma falha não impede as demais, e um título que
 * já foi criado antes nunca é reenviado (a trava está em `enviarTituloSienge`). Cada NF criada põe na fila a substituição da PRC.
 */
export async function criarLoteNF(linhas: LinhaLoteNF[], aoProgredir?: (resultados: ResultadoLinhaNF[]) => void): Promise<ResultadoLinhaNF[]> {
  const resultados: ResultadoLinhaNF[] = [];
  for (const l of linhas) {
    const r = await enviarTituloSienge(l.planejado);
    if (r.ok) {
      try {
        await pedirSubstituicao({ documentoPRC: l.documentoPRC, documentoNF: l.chave, numeroOS: l.numeroOS, beneficiario: l.beneficiario, valorCentavos: l.valorCentavos });
      } catch (e) {
        // A NF já existe no Sienge: a falha da fila não a desfaz, só precisa aparecer.
        r.mensagem = `${r.mensagem} A substituição da PRC não entrou na fila (${(e as Error).message}): use "Gerar pedidos pendentes".`;
      }
    }
    resultados.push({ ...r, chave: l.chave });
    aoProgredir?.([...resultados]);
  }
  return resultados;
}
