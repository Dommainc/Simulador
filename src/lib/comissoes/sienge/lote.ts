/**
 * Título em lote: em vez de um título por venda, um só por beneficiário e empreendimento, com a soma das vendas
 * aprovadas. Cada venda continua marcada com o seu documento (`OS2026-00003-101`), apontando para o título do lote
 * (`LT2026-00003-101`), para o registro da OS, o portal e a conferência de pagamento enxergarem a NF dela.
 */
import { banco as supabase } from "@/lib/comissoes/banco";
import { listarAprovacoes } from "@/lib/comissoes/aprovacao/cliente";
import { documentoPRCdaNF } from "@/lib/comissoes/cienge/documento";
import type { EnvioPlanejado } from "@/lib/comissoes/cienge/tipos";
import { lerParametros } from "@/lib/comissoes/config/repositorio";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { normalizar } from "@/lib/comissoes/os/chave";
import { listarOS } from "@/lib/comissoes/os/emissao";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { diaDoPagamento, vencimentoDoPagamento } from "./agenda";
import { anexarOSNoTitulo } from "./anexo";
import { enviarTituloSienge, listarDocumentosEnviados, prepararEnvioOS, type ResultadoTitulo } from "./envioOS";

export type VendaNoLote = {
  /** Documento desta venda para este beneficiário; é o que impede de pagá-la duas vezes. */
  documento: string;
  numeroOS: string;
  cliente: string;
  unidade: string;
  papel: string;
  valorCentavos: number;
  /** Venda antiga que ainda tem uma PRC aberta no Sienge. */
  temPRC: boolean;
};

export type ItemParaLote = VendaNoLote & { beneficiario: string; empreendimento: string; planejado: EnvioPlanejado };

export type GrupoAPagar = {
  chave: string;
  beneficiario: string;
  empreendimento: string;
  empresa: "MAD" | "SPE";
  vendas: VendaNoLote[];
  totalCentavos: number;
  /** Título de uma das vendas: dele vêm credor, empresa, tipo de documento, centro de custo e apropriação. */
  base: EnvioPlanejado;
};

type PayloadTitulo = { creditorId?: number; debtorId?: number; budgetCategories?: { costCenterId?: number }[] };

/** Um grupo por credor, empreendimento e empresa que paga (no House paga a MAD; no IMOB, a SPE). */
export function agruparPorBeneficiario(itens: ItemParaLote[]): GrupoAPagar[] {
  const grupos = new Map<string, GrupoAPagar>();
  for (const { beneficiario, empreendimento, planejado, ...venda } of itens) {
    const p = planejado.payload as PayloadTitulo;
    const chave = [p.creditorId, p.debtorId, p.budgetCategories?.[0]?.costCenterId, normalizar(empreendimento)].join("|");
    const grupo = grupos.get(chave) ?? { chave, beneficiario, empreendimento, empresa: planejado.empresaPagadora.tipo, vendas: [], totalCentavos: 0, base: planejado };
    grupo.vendas.push(venda);
    grupo.totalCentavos += venda.valorCentavos;
    grupos.set(chave, grupo);
  }
  for (const g of grupos.values()) g.vendas.sort((a, b) => a.numeroOS.localeCompare(b.numeroOS));
  return [...grupos.values()].sort((a, b) => a.empreendimento.localeCompare(b.empreendimento, "pt-BR") || a.beneficiario.localeCompare(b.beneficiario, "pt-BR"));
}

/**
 * O título único do grupo. O número é `LT<ano>-<primeira OS>-<credor>` (até 20 caracteres no Sienge); como cada venda
 * entra em um título só, ele não se repete.
 */
export function montarTituloDoLote(grupo: GrupoAPagar, opcoes: { hoje: string; vencimento: string; jaUsados: Set<string> }): EnvioPlanejado {
  const credor = (grupo.base.payload as PayloadTitulo).creditorId;
  const primeira = grupo.vendas.map((v) => v.numeroOS).sort()[0];
  const raiz = `LT${primeira.replace(/^OS-/, "")}-${credor}`;
  let documento = raiz;
  for (let n = 2; opcoes.jaUsados.has(documento); n++) documento = `${raiz}-${n}`;

  const pessoa = grupo.base.credores[0];
  const quantas = grupo.vendas.length === 1 ? "1 venda" : `${grupo.vendas.length} vendas`;
  const notes = [
    `Comissão de ${quantas} - ${grupo.empreendimento}`,
    `Beneficiário: ${grupo.beneficiario}`,
    pessoa?.pix ? `Pix: ${pessoa.pix}` : null,
    pessoa?.titular ? `Titular: ${pessoa.titular}` : null,
    grupo.vendas.map((v) => `${v.numeroOS}${v.unidade ? ` ${v.unidade}` : ""} ${formatarBRL(v.valorCentavos)}`).join("; "),
  ]
    .filter(Boolean)
    .join(" | ")
    .replace(/\s+/g, " ")
    .slice(0, 500);

  return {
    ...grupo.base,
    credores: pessoa ? [{ ...pessoa, valorCentavos: grupo.totalCentavos }] : [],
    payload: {
      ...grupo.base.payload,
      documentNumber: documento,
      issueDate: opcoes.hoje,
      billDate: opcoes.hoje,
      baseDate: opcoes.hoje,
      dueDate: opcoes.vencimento,
      totalInvoiceAmount: Number((grupo.totalCentavos / 100).toFixed(2)),
      notes,
    },
  };
}

const hojeISO = () => new Date().toISOString().slice(0, 10);
const chaveLote = (documento: string) => `sienge_lote_${documento}`;

/** Vendas que já estão num título de lote criado no Sienge. */
async function vendasEmLotes(enviados: Set<string>): Promise<Set<string>> {
  const { data, error } = await supabase.from("configuracoes").select("chave, valor").like("chave", "sienge_lote_%");
  if (error) throw error;
  const saida = new Set<string>();
  for (const l of data ?? []) {
    if (!enviados.has(String(l.chave).replace(/^sienge_lote_/, ""))) continue; // o envio falhou: as vendas seguem a pagar
    for (const v of (JSON.parse(String(l.valor)) as { vendas?: string[] }).vendas ?? []) saida.add(v);
  }
  return saida;
}

export type APagar = {
  grupos: GrupoAPagar[];
  /** Vendas aprovadas que ainda não podem virar título (falta cadastro). */
  bloqueios: { numeroOS: string; mensagens: string[] }[];
  aguardandoAprovacao: number;
  vencimento: string;
};

/** O que há para pagar: só vendas aprovadas nas três alçadas e que ainda não estão em nenhum título. */
export async function listarAPagar(): Promise<APagar> {
  const [painel, ordens, enviados, parametros] = await Promise.all([listarAprovacoes(), listarOS({ tipo: "comissao" }), listarDocumentosEnviados(), lerParametros("sienge")]);
  const emLote = await vendasEmLotes(enviados);
  const aprovadas = new Set(painel.itens.filter((i) => i.estado.situacao === "aprovada").map((i) => i.osId));
  const dia = diaDoPagamento(null, parametros.sienge_dia_pagamento);
  const itens: ItemParaLote[] = [];
  const bloqueios: APagar["bloqueios"] = [];

  for (const os of ordens) {
    if (os.status !== "gerada" || !os.snapshot || !aprovadas.has(os.id)) continue;
    const dados = os.snapshot as unknown as DadosOS;
    const preparo = await prepararEnvioOS(dados, { numero: os.numero, reservaCv: os.venda_cv_id ?? "", diaPagamento: dia, hoje: hojeISO(), tipo: "nf" });
    for (const t of preparo.titulos) {
      const documento = String((t.payload as { documentNumber?: string }).documentNumber ?? "");
      if (emLote.has(documento)) continue;
      itens.push({
        documento,
        numeroOS: os.numero,
        cliente: dados.venda?.cliente?.valor ?? "",
        unidade: [dados.venda?.bloco?.valor && `Bl ${dados.venda.bloco.valor}`, dados.venda?.unidade?.valor && `Un ${dados.venda.unidade.valor}`].filter(Boolean).join(" "),
        papel: t.credores[0]?.rotulo ?? "",
        valorCentavos: t.credores[0]?.valorCentavos ?? 0,
        temPRC: enviados.has(documentoPRCdaNF(documento)),
        beneficiario: t.credores[0]?.nome ?? "",
        empreendimento: dados.venda?.empreendimento?.valor ?? "",
        planejado: t,
      });
    }
    if (preparo.bloqueios.length > 0) bloqueios.push({ numeroOS: os.numero, mensagens: preparo.bloqueios });
  }

  return {
    grupos: agruparPorBeneficiario(itens),
    bloqueios,
    aguardandoAprovacao: painel.itens.filter((i) => i.estado.situacao === "aguardando").length,
    vencimento: vencimentoDoPagamento(hojeISO(), dia),
  };
}

/** Cria no Sienge o título único de um grupo, marca cada venda dele como enviada e anexa as OS. */
export async function gerarTituloDoLote(grupo: GrupoAPagar, vencimento: string): Promise<ResultadoTitulo> {
  const enviados = await listarDocumentosEnviados();
  const titulo = montarTituloDoLote(grupo, { hoje: hojeISO(), vencimento, jaUsados: enviados });
  const documento = String((titulo.payload as { documentNumber: string }).documentNumber);
  const emLote = await vendasEmLotes(enviados);
  // Outra pessoa pode ter gerado o título enquanto esta tela estava aberta.
  if (grupo.vendas.some((v) => enviados.has(v.documento) || emLote.has(v.documento))) {
    return { documento, ok: false, mensagem: "Alguma destas vendas já entrou em um título. Atualize a tela." };
  }

  // Antes de enviar, registra quais vendas vão no título: se ele nascer, elas nunca entram em outro.
  const lote = { vendas: grupo.vendas.map((v) => v.documento), totalCentavos: grupo.totalCentavos, beneficiario: grupo.beneficiario, empreendimento: grupo.empreendimento };
  const { error } = await supabase.from("configuracoes").upsert({ chave: chaveLote(documento), valor: JSON.stringify(lote) });
  if (error) return { documento, ok: false, mensagem: "Não consegui preparar o lote: nada foi enviado ao Sienge." };

  const r = await enviarTituloSienge(titulo);
  if (!r.ok) return r;

  const { data } = await supabase.from("configuracoes").select("valor").eq("chave", `sienge_titulo_${documento}`).maybeSingle();
  const envio = data ? (JSON.parse(String(data.valor)) as { enviadoEm?: string; id?: unknown; issueDate?: string }) : null;
  const { error: erroVendas } = await supabase.from("configuracoes").upsert(
    grupo.vendas.map((v) => ({
      chave: `sienge_titulo_${v.documento}`,
      valor: JSON.stringify({ enviadoEm: envio?.enviadoEm ?? new Date().toISOString(), id: envio?.id ?? null, issueDate: envio?.issueDate ?? hojeISO(), lote: documento }),
    })),
  );

  const avisos: string[] = [];
  if (erroVendas) avisos.push("As vendas não ficaram marcadas como enviadas no registro: não gere de novo.");
  const billId = Number(envio?.id);
  const ordens = [...new Set(grupo.vendas.map((v) => v.numeroOS))];
  if (Number.isInteger(billId) && billId > 0) {
    const semAnexo: string[] = [];
    for (const [n, numeroOS] of ordens.entries()) {
      const anexo = await anexarOSNoTitulo(billId, numeroOS, `${documento}_${n + 1}`).catch(() => ({ ok: false }));
      if (!anexo.ok) semAnexo.push(numeroOS);
    }
    if (semAnexo.length) avisos.push(`Não consegui anexar o PDF de: ${semAnexo.join(", ")}.`);
  } else {
    avisos.push("PDFs não anexados: o Sienge não devolveu o número do título.");
  }
  const comPRC = grupo.vendas.filter((v) => v.temPRC).map((v) => v.numeroOS);
  if (comPRC.length) avisos.push(`Há PRC antiga aberta no Sienge em: ${comPRC.join(", ")}. Peça ao financeiro para baixar.`);

  const quantas = grupo.vendas.length === 1 ? "1 venda" : `${grupo.vendas.length} vendas`;
  return { documento, ok: true, mensagem: [`Título criado para ${grupo.beneficiario}: ${formatarBRL(grupo.totalCentavos)}, ${quantas}.`, ...avisos].join(" ") };
}
