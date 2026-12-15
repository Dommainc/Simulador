import { pagamentosDaOS, type PagamentoTitulo } from "@/lib/comissoes/sienge/envioOS";
import { titulosDaOS } from "@/lib/comissoes/sienge/titulos";
import type { OrdemServico } from "./emissao";
import type { DadosOS } from "./tipos";

/**
 * Registros de comissão (uma OS por simulação): em que etapa cada um está, entre o simulador e o Sienge.
 * OS gerada → PRC no Sienge → NF no Sienge → paga (baixa da NF). Nada vem do CV.
 */
export type EtapaRegistro = "a-enviar" | "no-sienge" | "paga" | "cancelada";

export type Marcos = { os: boolean; prc: boolean; nf: boolean; pago: boolean };

export type Registro = {
  os: OrdemServico;
  dados: DadosOS | null;
  etapa: EtapaRegistro;
  marcos: Marcos;
  /** Títulos de NF pagos e o total de NF da OS. */
  pagos: number;
  totalNF: number;
  ultimaBaixa: string | null;
  totalCentavos: number;
};

export const ROTULO_ETAPA: Record<EtapaRegistro, string> = {
  "a-enviar": "A enviar",
  "no-sienge": "No Sienge",
  paga: "Paga",
  cancelada: "Cancelada",
};

export function registroDaOS(os: OrdemServico, enviados: Iterable<string> | undefined, pagamentos: Record<string, PagamentoTitulo>): Registro {
  const dados = (os.snapshot as unknown as DadosOS | null) ?? null;
  const docs = titulosDaOS(enviados ?? [], os.numero);
  const p = pagamentosDaOS(os.numero, pagamentos);
  const totalNF = Math.max(docs.nf.length, p.total);
  const pago = totalNF > 0 && p.pagos === totalNF;
  const marcos: Marcos = { os: true, prc: docs.prc.length > 0, nf: totalNF > 0, pago };
  const etapa: EtapaRegistro = os.status !== "gerada" ? "cancelada" : pago ? "paga" : marcos.prc || marcos.nf ? "no-sienge" : "a-enviar";
  return { os, dados, etapa, marcos, pagos: p.pagos, totalNF, ultimaBaixa: p.ultimaData, totalCentavos: dados?.totalCentavos ?? 0 };
}

/** Números do topo da lista: OS do mês, quanto falta enviar, quanto está no Sienge e quanto já foi pago (OS canceladas não contam). */
export function resumirRegistros(registros: Registro[], hoje = new Date()) {
  const mes = hoje.toISOString().slice(0, 7);
  const ativos = registros.filter((r) => r.etapa !== "cancelada");
  const soma = (lista: Registro[]) => lista.reduce((s, r) => s + r.totalCentavos, 0);
  const por = (e: EtapaRegistro) => ativos.filter((r) => r.etapa === e);
  const doMes = ativos.filter((r) => r.os.criado_em.slice(0, 7) === mes);
  return {
    mes: { qtd: doMes.length, centavos: soma(doMes) },
    aEnviar: { qtd: por("a-enviar").length, centavos: soma(por("a-enviar")) },
    noSienge: { qtd: por("no-sienge").length, centavos: soma(por("no-sienge")) },
    pagas: { qtd: por("paga").length, centavos: soma(por("paga")) },
  };
}

/** Texto curto da venda: "Empreendimento · Bl 03 · Un 208". */
export function descreverVenda(d: DadosOS | null, reserva = ""): string {
  const v = d?.venda;
  if (!v) return reserva;
  return [v.empreendimento.valor, v.bloco.valor && `Bl ${v.bloco.valor}`, v.unidade.valor && `Un ${v.unidade.valor}`].filter(Boolean).join(" · ");
}
