/**
 * Portal do corretor: monta, a partir das OS, do registro de envio ao Sienge e das comissões da reserva no CV, as
 * comissões de UM corretor em três etapas (previstas, pendentes, pagas). Puro: o servidor junta os dados e chama
 * estas funções; a tela só recebe o resultado, já sem dados de outras pessoas, CPF, banco ou regras internas.
 */
import { documentoDoTitulo, documentoPRCdaNF } from "@/lib/comissoes/cienge/documento";
import { etapaDaLinha } from "@/lib/comissoes/sienge/titulos";
import { vencimentoDoPagamento } from "@/lib/comissoes/sienge/agenda";
import type { DadosOS, Pessoa } from "@/lib/comissoes/os/tipos";

/** Prevista (reserva no CV, ou OS com PRC criada ou por criar), pendente (título de NF criado, aguardando baixa) ou paga (baixa da NF). */
export type SituacaoComissao = "prevista" | "pendente" | "paga";

export type LinhaPortal = {
  chave: string;
  situacao: SituacaoComissao;
  numeroOS: string | null;
  reserva: string | null;
  empreendimento: string;
  unidade: string;
  /** Nome do cliente abreviado ("Maria S."). */
  cliente: string;
  dataVenda: string | null;
  /** Papel em que o corretor recebe ("Corretor", "Outro corretor"…). */
  papel: string;
  valorCentavos: number;
  /** Vencimento previsto do título (dia do mês seguinte à venda). */
  vencimento: string | null;
  dataPagamento: string | null;
  /** Texto curto do andamento: "Aguardando envio ao Sienge", "Título no Sienge", "Pago em…", "Reserva no CV". */
  andamento: string;
};

export type ResumoPortal = { previstas: number; pendentes: number; pagas: number; quantidade: Record<SituacaoComissao, number> };

export type OrdemParaPortal = { numero: string; status: string; venda_cv_id: string | null; criado_em: string; snapshot: unknown };

export type PagamentoTitulo = { pago: boolean; dataPagamento: string | null };

export type ContextoLiberadas = {
  /** Código do credor no Sienge, pelo CPF/CNPJ (só dígitos). */
  codigoSiengePorDocumento: (documento: string) => number | null;
  /** O título com este número de documento (PRC ou NF) já foi criado no Sienge? */
  tituloEnviado: (documentNumber: string) => boolean;
  /** Situação de pagamento conhecida do título de NF (null = ainda não consultada). A PRC nunca é consultada. */
  pagamento: (documentNumber: string) => PagamentoTitulo | null;
  /** Dia do pagamento (1–28) da OS: o da regra ou o geral. */
  diaPagamento: (regraId: string | null) => number;
};

const soDigitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const ehCorretorCV = (para: unknown) => ["CR", "CC"].includes(String(para ?? "").toUpperCase());

/** "Maria da Silva Souza" → "Maria S." (o corretor vê de quem é a venda sem expor o nome completo). */
export function abreviarNome(nome: unknown): string {
  const partes = String(nome ?? "").trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "";
  const ultimo = partes.length > 1 ? partes[partes.length - 1] : "";
  return ultimo ? `${partes[0]} ${ultimo[0].toUpperCase()}.` : partes[0];
}

/** Número do documento do título no Sienge (mesma regra de `montarEnvio`): OS2026-00003-<código do credor>. */
export { documentoDoTitulo };

const daPessoa = (p: Pessoa | undefined, idCorretor: string) => !!p?.cv && ehCorretorCV(p.cv.para) && String(p.cv.quem) === idCorretor;

/** Linhas das OS geradas: a parte do corretor em cada uma (OS canceladas não entram). A etapa vem dos títulos PRC e NF no Sienge. */
export function linhasDasOS(ordens: OrdemParaPortal[], idCorretor: string, ctx: ContextoLiberadas): LinhaPortal[] {
  const saida: LinhaPortal[] = [];
  for (const os of ordens) {
    if (os.status !== "gerada" || !os.snapshot || typeof os.snapshot !== "object") continue;
    const d = os.snapshot as DadosOS & { regra?: { id?: string } };
    const parcelas: { pessoa: Pessoa; papel: string; valor: number }[] = [];
    if (d.principalPessoa && daPessoa(d.principalPessoa, idCorretor)) parcelas.push({ pessoa: d.principalPessoa, papel: d.principal.rotulo, valor: d.principal.valorCentavos });
    for (const b of d.beneficiarios ?? []) if (daPessoa(b, idCorretor)) parcelas.push({ pessoa: b, papel: b.rotulo, valor: b.valorCentavos });

    const usados = new Map<string, number>();
    parcelas.forEach((p, i) => {
      if (!(p.valor > 0)) return;
      const codigo = ctx.codigoSiengePorDocumento(soDigitos(p.pessoa.documento?.valor));
      let documento: string | null = null; // número da NF; a PRC tem o mesmo número com o prefixo PRC
      if (codigo != null) {
        const base = documentoDoTitulo(os.numero, codigo);
        const n = (usados.get(base) ?? 0) + 1;
        usados.set(base, n);
        documento = n === 1 ? base : `${base}-${n}`;
      }
      const nfCriada = documento ? ctx.tituloEnviado(documento) : false;
      const prcCriada = documento ? ctx.tituloEnviado(documentoPRCdaNF(documento)) : false;
      const pag = documento && nfCriada ? ctx.pagamento(documento) : null;
      const { etapa, andamento } = etapaDaLinha({ prc: prcCriada, nf: nfCriada, paga: !!pag?.pago });
      const dataVenda = d.venda?.dataVenda || null;
      const vencimento = dataVenda && /^\d{4}-\d{2}-\d{2}$/.test(dataVenda) ? vencimentoDoPagamento(dataVenda, ctx.diaPagamento(d.regra?.id ?? null)) : null;
      saida.push({
        chave: `${os.numero}#${i}`,
        situacao: etapa,
        numeroOS: os.numero,
        reserva: os.venda_cv_id,
        empreendimento: d.venda?.empreendimento?.valor ?? "",
        unidade: [d.venda?.bloco?.valor, d.venda?.unidade?.valor].filter(Boolean).join(" · "),
        cliente: abreviarNome(d.venda?.cliente?.valor),
        dataVenda,
        papel: p.papel,
        valorCentavos: p.valor,
        vencimento,
        dataPagamento: etapa === "paga" ? (pag?.dataPagamento ?? null) : null,
        andamento,
      });
    });
  }
  return saida;
}

export function resumir(linhas: LinhaPortal[]): ResumoPortal {
  const r: ResumoPortal = { previstas: 0, pendentes: 0, pagas: 0, quantidade: { prevista: 0, pendente: 0, paga: 0 } };
  for (const l of linhas) {
    r.quantidade[l.situacao]++;
    if (l.situacao === "prevista") r.previstas += l.valorCentavos;
    else if (l.situacao === "pendente") r.pendentes += l.valorCentavos;
    else r.pagas += l.valorCentavos;
  }
  return r;
}

/** Mais recentes primeiro (pela data da venda; sem data, no fim). */
export const ordenarLinhas = (linhas: LinhaPortal[]) =>
  [...linhas].sort((a, b) => (b.dataVenda ?? "").localeCompare(a.dataVenda ?? "") || a.chave.localeCompare(b.chave));
