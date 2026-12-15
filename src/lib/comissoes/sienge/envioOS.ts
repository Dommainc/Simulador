import { banco as supabase } from "@/lib/comissoes/banco";
import { listarBeneficiarios } from "@/lib/comissoes/beneficiarios/repositorio";
import { montarCodigos, listarEmpreendimentosSienge, lerPadroes } from "@/lib/comissoes/cienge/repositorio";
import type { TipoTitulo } from "@/lib/comissoes/cienge/documento";
import { montarEnvio } from "@/lib/comissoes/cienge/montarEnvio";
import type { EnvioPlanejado } from "@/lib/comissoes/cienge/tipos";
import { normalizar } from "@/lib/comissoes/os/chave";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { lerParametros } from "@/lib/comissoes/config/repositorio";
import { PRC_LIGADA } from "./prc";
import { anexarOSNoTitulo, numeroDaOSdoDocumento, type ResultadoAnexo } from "./anexo";
import { acharCentroDoEmpreendimento, acharCentroReceitasComissoes, diaDoPagamento, podeEnviarAutomatico, vencimentoDoPagamento } from "./agenda";
import { listarCentrosCustoSienge } from "@/lib/comissoes/config/repositorio";

export type OpcoesEnvioOS = {
  numero: string;
  reservaCv: string;
  diaPagamento: number;
  hoje: string;
  /** PRC (previsão, criada ao confirmar o envio da OS) ou NF (definitivo, criado depois, em lote). */
  tipo: TipoTitulo;
};

export type PreparoOS = {
  /** Títulos prontos para enviar (rota "titulo"). */
  titulos: EnvioPlanejado[];
  /** Itens que ainda não podem ser enviados (código faltando, canal imob, etc.). */
  bloqueios: string[];
  /** Títulos desta OS que já foram enviados antes (não reenviar). */
  jaEnviados: string[];
  /** Vencimento de todos os títulos desta OS (dia escolhido do mês seguinte à venda). */
  vencimento: string;
  /** Todos os títulos planejados da OS, um por beneficiário (enviados, prontos ou bloqueados), para a tela do registro. */
  todos?: TituloDaOS[];
};

/** Um título planejado da OS: documento, credor, valor e o que falta para enviar (se faltar). */
export type TituloDaOS = { documento: string; nome: string; rotulo: string; valorCentavos: number; pendencia: string | null };

const chaveEnvio = (documento: string) => `sienge_titulo_${documento}`;
const chaveOS = (numero: string) => `sienge_os_${numero}`;

/** Estado do envio de uma OS ao Sienge, guardado para aparecer no Histórico. */
export type EstadoOS = {
  estado: "enviado" | "pendente" | "erro";
  /** Motivo (pendente) ou mensagem (erro). */
  motivo?: string;
  titulos?: { documento: string; ok: boolean; mensagem: string }[];
  em: string;
};

/** Monta os títulos da OS a partir do snapshot salvo, com o vencimento da regra. Nada é enviado aqui. */
export async function prepararEnvioOS(dados: DadosOS, opcoes: OpcoesEnvioOS): Promise<PreparoOS> {
  const [padroes, empreendimentos, beneficiarios] = await Promise.all([lerPadroes(), listarEmpreendimentosSienge(), listarBeneficiarios()]);
  const chave = normalizar(dados.venda.empreendimento.valor);
  const emp = empreendimentos.find((e) => e.empreendimento_chave === chave) ?? null;
  const codigos = montarCodigos(padroes, emp, beneficiarios);
  // Centro de custo do título: o da empresa devedora (MAD no House) com o nome do empreendimento. O Sienge exige essa ligação.
  const centros = await listarCentrosCustoSienge();
  codigos.empreendimento = {
    buildingId: emp?.building_id ?? null,
    departmentId: emp?.department_id ?? null,
    resourceItem: emp?.resource_item ?? null,
    // House: centro da MAD com o nome do empreendimento. IMOB: "Receitas / Comissões" da SPE (a empresa devedora).
    centroCustoId: dados.venda.canal === "imob" ? acharCentroReceitasComissoes(centros, codigos.empresaSPE ?? null) : acharCentroDoEmpreendimento(centros, codigos.empresaMAD ?? null, dados.venda.empreendimento.valor),
  };
  const vencimento = vencimentoDoPagamento(dados.venda.dataVenda, opcoes.diaPagamento);

  const planos = montarEnvio({
    dados,
    numeroOS: opcoes.numero,
    reservaCv: opcoes.reservaCv,
    codigos,
    primeiroVencimento: vencimento,
    parcelas: 1,
    hoje: opcoes.hoje,
    tipoTitulo: opcoes.tipo,
  });

  const bloqueios: string[] = [];
  const titulos: EnvioPlanejado[] = [];
  const jaEnviados: string[] = [];
  const todos: TituloDaOS[] = [];

  for (const p of planos) {
    const doc = String((p.payload as { documentNumber?: string }).documentNumber ?? "");
    const pend = p.pendencias.map((x) => x.mensagem);
    todos.push({
      documento: doc,
      nome: p.credores[0]?.nome ?? "",
      rotulo: p.credores[0]?.rotulo ?? "",
      valorCentavos: Math.round(((p.payload as { totalInvoiceAmount?: number }).totalInvoiceAmount ?? 0) * 100),
      pendencia: pend.length > 0 ? pend.join(" ") : null,
    });
    if (pend.length > 0) {
      bloqueios.push(`${p.credores[0]?.rotulo ?? "Título"} (${p.credores[0]?.nome ?? ""}): ${pend.join(" ")}`);
      continue;
    }
    if (await jaFoiEnviado(doc)) {
      jaEnviados.push(doc);
      continue;
    }
    titulos.push(p);
  }
  return { titulos, bloqueios, jaEnviados, vencimento, todos };
}

/** Todos os documentos (PRC e NF) já enviados ao Sienge por este módulo. */
export async function listarDocumentosEnviados(): Promise<Set<string>> {
  const { data, error } = await supabase.from("configuracoes").select("chave").like("chave", "sienge_titulo_%");
  if (error) throw error;
  return new Set((data ?? []).map((l) => String(l.chave).replace(/^sienge_titulo_/, "")));
}

/** Já há um envio registrado para este documento? (evita duplicar no Sienge) */
export async function jaFoiEnviado(documento: string): Promise<boolean> {
  const { data, error } = await supabase.from("configuracoes").select("chave").eq("chave", chaveEnvio(documento)).maybeSingle();
  if (error) throw error;
  return data !== null;
}

export type ResultadoTitulo = { documento: string; ok: boolean; mensagem: string };

/** Envia UM título ao Sienge pela função sienge-proxy. Se der certo, registra o envio para não repetir. */
export async function enviarTituloSienge(planejado: EnvioPlanejado): Promise<ResultadoTitulo> {
  const documento = String((planejado.payload as { documentNumber?: string }).documentNumber ?? "");
  // Trava única: com a PRC desligada, nenhuma tela consegue criar uma.
  if (!PRC_LIGADA && documento.startsWith("PRC")) return { documento, ok: false, mensagem: "A PRC está desligada: o sistema lança só a NF." };
  if (await jaFoiEnviado(documento)) return { documento, ok: false, mensagem: "Já enviado antes: não reenviei." };

  const { data, error } = await supabase.functions.invoke("sienge-proxy", { body: { recurso: "criarTitulo", titulo: planejado.payload } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let mensagem = "Não foi possível falar com o servidor.";
    if (ctx && typeof ctx.json === "function") {
      try {
        mensagem = (await ctx.json()).mensagem ?? mensagem;
      } catch {
        /* mantém a mensagem padrão */
      }
    }
    return { documento, ok: false, mensagem };
  }

  const status = Number(data?.status ?? 0);
  if (status >= 200 && status < 300) {
    const id = (data?.resposta as { id?: unknown } | null)?.id ?? null;
    // A data de emissão precisa ficar no registro: é com ela que se consulta a baixa do título no Sienge.
    const issueDate = (planejado.payload as { issueDate?: string }).issueDate;
    const { error: e } = await supabase.from("configuracoes").upsert({ chave: chaveEnvio(documento), valor: JSON.stringify({ enviadoEm: new Date().toISOString(), id, issueDate, resposta: data?.resposta ?? null }) });
    const base = `Criado no Sienge${id ? ` (nº ${id})` : ""}`;
    if (e) return { documento, ok: true, mensagem: `${base}, mas não consegui registrar o envio aqui: não reenvie.` };
    // Anexa o PDF da OS ao título. Se o anexo falhar, o título continua criado: a falha aparece na mensagem.
    const numeroOS = numeroDaOSdoDocumento(documento);
    const billId = Number(id);
    // O título em lote reúne várias OS: quem anexa os PDFs é o lote (sienge/lote.ts).
    if (documento.startsWith("LT")) return { documento, ok: true, mensagem: `${base}.` };
    if (!numeroOS || !Number.isInteger(billId) || billId <= 0) return { documento, ok: true, mensagem: `${base}. Anexo da OS não enviado: o Sienge não devolveu o id do título.` };
    let anexo: ResultadoAnexo;
    try {
      anexo = await anexarOSNoTitulo(billId, numeroOS, documento);
    } catch (err) {
      anexo = { ok: false, mensagem: err instanceof Error ? err.message : "erro desconhecido" };
    }
    return { documento, ok: true, mensagem: `${base}. Anexo da OS: ${anexo.mensagem}` };
  }
  const corpo = data?.resposta as { message?: string; errors?: unknown } | null;
  return { documento, ok: false, mensagem: `O Sienge recusou (HTTP ${status || "sem resposta"}): ${corpo?.message ?? JSON.stringify(corpo ?? "")}`.slice(0, 3000) };
}

// ---- Estado do envio por OS (aparece no Histórico) ---------------------------------------------------------------------

/** Grava o estado do envio de uma OS (enviado, pendente ou erro). */
export async function registrarEstadoOS(numero: string, estado: Omit<EstadoOS, "em">): Promise<void> {
  const valor: EstadoOS = { ...estado, em: new Date().toISOString() };
  const { error } = await supabase.from("configuracoes").upsert({ chave: chaveOS(numero), valor: JSON.stringify(valor) });
  if (error) throw error;
}

/** Estados de todas as OS que já passaram pelo envio, por número da OS. */
export async function listarEstadosOS(): Promise<Record<string, EstadoOS>> {
  const { data, error } = await supabase.from("configuracoes").select("chave, valor").like("chave", "sienge_os_%");
  if (error) throw error;
  const saida: Record<string, EstadoOS> = {};
  for (const l of data ?? []) {
    try {
      saida[(l.chave as string).replace(/^sienge_os_/, "")] = JSON.parse(l.valor as string) as EstadoOS;
    } catch {
      /* estado ilegível: ignora */
    }
  }
  return saida;
}

/**
 * Envio automático, logo depois de gerar a OS. Só envia se a chave geral estiver ligada, a regra estiver liberada e não houver
 * bloqueios. Caso contrário registra "pendente" com o motivo, para aparecer no Histórico. Nunca reenvia nem apaga nada.
 */
export async function enviarAutomatico(
  os: { numero: string; snapshot: DadosOS; reservaCv: string },
  regra: { enviarSienge?: boolean; diaPagamento?: number | null },
): Promise<EstadoOS | null> {
  if (!PRC_LIGADA || !regra.enviarSienge) return null; // PRC desligada ou regra não liberada: não há o que registrar
  const geral = await lerParametros("sienge");
  const dia = diaDoPagamento(regra.diaPagamento, geral.sienge_dia_pagamento);
  // O envio ao gerar a OS é o da PRC; o título de NF é criado depois, em lote.
  const preparo = await prepararEnvioOS(os.snapshot, { numero: os.numero, reservaCv: os.reservaCv, diaPagamento: dia, hoje: new Date().toISOString().slice(0, 10), tipo: "prc" });

  if (geral.sienge_envio_automatico !== "sim") {
    const e: Omit<EstadoOS, "em"> = { estado: "pendente", motivo: "O envio automático está desligado nas Configurações. Envie pelo Histórico quando quiser." };
    await registrarEstadoOS(os.numero, e);
    return { ...e, em: new Date().toISOString() };
  }
  if (!podeEnviarAutomatico("sim", true, preparo.bloqueios.length)) {
    const e: Omit<EstadoOS, "em"> = { estado: "pendente", motivo: preparo.bloqueios.join(" · ") || "Nada a enviar." };
    await registrarEstadoOS(os.numero, e);
    return { ...e, em: new Date().toISOString() };
  }

  const resultados: ResultadoTitulo[] = [];
  for (const t of preparo.titulos) {
    const r = await enviarTituloSienge(t);
    resultados.push(r);
    if (!r.ok) break; // para no primeiro erro
  }
  const tudoOk = resultados.length > 0 && resultados.every((r) => r.ok);
  const e: Omit<EstadoOS, "em"> = tudoOk
    ? { estado: "enviado", titulos: resultados }
    : { estado: "erro", motivo: resultados.find((r) => !r.ok)?.mensagem ?? "Nenhum título foi enviado.", titulos: resultados };
  await registrarEstadoOS(os.numero, e);
  return { ...e, em: new Date().toISOString() };
}

export type EnvioPRC = { estado: "enviado" | "erro" | "pendente"; motivo?: string; resultados: ResultadoTitulo[]; bloqueios: string[] };

/**
 * Cria as PRCs de uma OS recém-gerada, um título por beneficiário, quando a pessoa pediu ("Gerar OS e enviar PRC"). Não
 * depende da chave de envio automático: o clique e a confirmação são o pedido. Títulos com bloqueio ficam de fora (pendente,
 * para enviar pelo registro), para no primeiro erro, nunca reenvia um título já enviado e registra o estado na OS.
 */
export async function enviarPRCsDaOS(os: { numero: string; regra_id: string | null; venda_cv_id: string | null }, dados: DadosOS): Promise<EnvioPRC> {
  const dia = await diaParaOS(os.regra_id);
  const preparo = await prepararEnvioOS(dados, { numero: os.numero, reservaCv: os.venda_cv_id ?? "", diaPagamento: dia, hoje: new Date().toISOString().slice(0, 10), tipo: "prc" });
  const resultados: ResultadoTitulo[] = [];
  for (const t of preparo.titulos) {
    const r = await enviarTituloSienge(t);
    resultados.push(r);
    if (!r.ok) break;
  }
  const falhou = resultados.find((r) => !r.ok);
  const estado: EnvioPRC["estado"] = falhou ? "erro" : resultados.length === 0 || preparo.bloqueios.length > 0 ? "pendente" : "enviado";
  const motivo = falhou?.mensagem ?? (preparo.bloqueios.length ? preparo.bloqueios.join(" · ") : resultados.length === 0 ? "Nenhuma PRC a enviar." : undefined);
  await registrarEstadoOS(os.numero, { estado, ...(motivo ? { motivo } : {}), titulos: resultados });
  return { estado, motivo, resultados, bloqueios: preparo.bloqueios };
}

/** Dia do pagamento de uma OS: o da regra dela, se tiver; senão o geral de Configurações. */
export async function diaParaOS(regraId: string | null): Promise<number> {
  let diaRegra: number | null = null;
  if (regraId) {
    const { data, error } = await supabase.from("regras").select("dia_pagamento").eq("id", regraId).maybeSingle();
    if (error) throw error;
    diaRegra = (data?.dia_pagamento as number | null | undefined) ?? null;
  }
  const geral = await lerParametros("sienge");
  return diaDoPagamento(diaRegra, geral.sienge_dia_pagamento);
}

// ---- Pagamento dos títulos (leitura da baixa no Sienge) ------------------------------------------------------------

export type PagamentoTitulo = { pago: boolean; dataPagamento: string | null; saldoCentavos?: number; consultadoEm?: string };

/** Situação de pagamento já consultada no Sienge, por número do documento do título. */
export async function listarPagamentos(): Promise<Record<string, PagamentoTitulo>> {
  const { data, error } = await supabase.from("configuracoes").select("chave, valor").like("chave", "comissoes_pagamento_%");
  if (error) throw error;
  const saida: Record<string, PagamentoTitulo> = {};
  for (const l of data ?? []) {
    try {
      saida[(l.chave as string).replace(/^comissoes_pagamento_/, "")] = JSON.parse(l.valor as string) as PagamentoTitulo;
    } catch {
      /* ilegível: ignora */
    }
  }
  return saida;
}

/** Pagamentos dos títulos de uma OS (documentos OS2026-00003-*). */
export function pagamentosDaOS(numeroOS: string, pagamentos: Record<string, PagamentoTitulo>): { total: number; pagos: number; ultimaData: string | null } {
  const prefixo = `${numeroOS.replace(/^OS-/, "OS")}-`;
  const daOS = Object.entries(pagamentos).filter(([doc]) => doc.startsWith(prefixo)).map(([, p]) => p);
  const pagos = daOS.filter((p) => p.pago);
  const ultimaData = pagos.map((p) => p.dataPagamento).filter((d): d is string => !!d).sort().pop() ?? null;
  return { total: daOS.length, pagos: pagos.length, ultimaData };
}
