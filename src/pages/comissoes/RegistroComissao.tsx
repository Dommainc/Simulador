import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Ban, CheckCircle2, CircleDot, CloudUpload, ExternalLink, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DialogoEnvioSienge } from "@/components/comissoes/os/DialogoEnvioSienge";
import { DialogoMotivo } from "@/components/comissoes/os/DialogoMotivo";
import { SubstituicoesPRC } from "@/components/comissoes/os/SubstituicoesPRC";
import { AprovacaoDaOS } from "@/components/comissoes/AprovacaoDaOS";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { pisoLocal } from "@/lib/comissoes/banco";
import { documentoPRCdaNF, type TipoTitulo } from "@/lib/comissoes/cienge/documento";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { abrirPDF } from "@/lib/comissoes/os/acoesPDF";
import { cancelarOS, listarOS, type OrdemServico } from "@/lib/comissoes/os/emissao";
import { descreverVenda, registroDaOS, ROTULO_ETAPA } from "@/lib/comissoes/os/registros";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { formatarData } from "@/lib/comissoes/sienge/data";
import { PRC_LIGADA } from "@/lib/comissoes/sienge/prc";
import { diaParaOS, listarDocumentosEnviados, listarEstadosOS, listarPagamentos, prepararEnvioOS } from "@/lib/comissoes/sienge/envioOS";
import { titulosDaOS } from "@/lib/comissoes/sienge/titulos";

type Props = { osId: string; onVoltar: () => void };

const hojeISO = () => new Date().toISOString().slice(0, 10);
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

type Situacao = { rotulo: string; cor: string };
const SIT = {
  pago: (data: string | null): Situacao => ({ rotulo: `Pago${data ? ` em ${formatarData(data)}` : ""}`, cor: "bg-emerald-100 text-emerald-800" }),
  nf: { rotulo: "NF no Sienge, em aberto", cor: "bg-[#dbe9fc] text-[#1f4a8f]" },
  prc: { rotulo: "PRC no Sienge, aguardando NF", cor: "bg-[#eef4fc] text-[#1f4a8f]" },
  semPRC: { rotulo: "PRC não enviada", cor: "bg-[#fff7e6] text-[#8a5a00]" },
  semNF: { rotulo: "NF não enviada", cor: "bg-[#fff7e6] text-[#8a5a00]" },
  bloqueado: { rotulo: "Falta cadastro", cor: "bg-amber-100 text-amber-900" },
};

/**
 * Registro de UMA comissão (OS): PDF, cancelar, quanto é e quanto já foi pago, pagamentos por beneficiário (PRC, NF e baixa no
 * Sienge, com o envio da NF por pessoa ou de todos) e a linha do tempo. Envios ao Sienge só para administradores, sempre com confirmação.
 */
export default function RegistroComissao({ osId, onVoltar }: Props) {
  const qc = useQueryClient();
  const { enviar: admin } = useAcessoComissoes();
  const consulta = useQuery({ queryKey: ["os", "todos", "", ""], queryFn: () => listarOS() });
  const os = consulta.data?.find((o) => o.id === osId) ?? null;
  const enviados = useQuery({ queryKey: ["sienge-enviados"], queryFn: listarDocumentosEnviados, enabled: admin });
  const pagamentos = useQuery({ queryKey: ["sienge-pagamentos"], queryFn: listarPagamentos });
  const estados = useQuery({ queryKey: ["sienge-estados-os"], queryFn: listarEstadosOS, enabled: admin });
  // Títulos planejados (um por beneficiário), com o documento de NF de cada um. Nada é enviado aqui.
  const planejados = useQuery({
    queryKey: ["sienge-planejados", osId],
    enabled: admin && !!os && os.tipo === "comissao",
    queryFn: async () => {
      const o = os as OrdemServico;
      const dia = await diaParaOS(o.regra_id ?? null);
      return prepararEnvioOS(o.snapshot as never, { numero: o.numero, reservaCv: o.venda_cv_id ?? "", diaPagamento: dia, hoje: hojeISO(), tipo: "nf" });
    },
  });

  const [envio, setEnvio] = useState<{ tipo: TipoTitulo; documentos?: string[] } | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const r = os ? registroDaOS(os, enviados.data, pagamentos.data ?? {}) : null;
  const d = r?.dados ?? null;
  const gerada = os?.status === "gerada";

  // Uma linha por beneficiário, com a situação no Sienge. Sem acesso ao Sienge (ou prêmio), só quem recebe e quanto.
  const linhas = useMemo(() => {
    const env = enviados.data ?? new Set<string>();
    const pag = pagamentos.data ?? {};
    if (planejados.data?.todos?.length) {
      return planejados.data.todos.map((t) => {
        const prc = env.has(documentoPRCdaNF(t.documento));
        const nf = env.has(t.documento);
        const p = pag[t.documento];
        const situacao = t.pendencia ? SIT.bloqueado : p?.pago ? SIT.pago(p.dataPagamento) : nf ? SIT.nf : prc ? SIT.prc : PRC_LIGADA ? SIT.semPRC : SIT.semNF;
        return { chave: t.documento, nome: t.nome, rotulo: t.rotulo, valorCentavos: t.valorCentavos, documento: t.documento, situacao, podeNF: PRC_LIGADA && prc && !nf && !t.pendencia, pendencia: t.pendencia, pago: !!p?.pago };
      });
    }
    if (!d) return [];
    const pessoas = [
      ...(d.principalPessoa ? [{ nome: d.principalPessoa.nome.valor, rotulo: d.principal.rotulo, valorCentavos: d.principal.valorCentavos }] : []),
      ...d.beneficiarios.map((b) => ({ nome: b.nome.valor, rotulo: b.rotulo, valorCentavos: b.valorCentavos })),
    ];
    return pessoas.map((p, i) => ({ chave: `${p.rotulo}-${i}`, ...p, documento: null as string | null, situacao: null as Situacao | null, podeNF: false, pendencia: null as string | null, pago: false }));
  }, [planejados.data, enviados.data, pagamentos.data, d]);

  const faltaPRC = admin && gerada && os?.tipo === "comissao" && linhas.some((l) => l.situacao === SIT.semPRC);
  const nfProntas = linhas.filter((l) => l.podeNF).map((l) => l.documento as string);
  const nfCriadas = linhas.filter((l) => l.documento && enviados.data?.has(l.documento)).map((l) => l.documento as string);
  const nfComPRC = nfCriadas.filter((doc) => enviados.data?.has(documentoPRCdaNF(doc)));
  const pagoCentavos = linhas.filter((l) => l.pago).reduce((s, l) => s + l.valorCentavos, 0);

  const cancelar = useMutation({
    mutationFn: (motivo: string) => cancelarOS(osId, motivo),
    onSuccess: (o) => {
      toast.success(`${o.numero} cancelada.`);
      setCancelando(false);
      qc.invalidateQueries({ queryKey: ["os"] });
    },
    onError: (e) => toast.error(`Não foi possível cancelar: ${mensagemDeErro(e)}`),
  });

  async function comPDF(acao: (o: OrdemServico) => Promise<void>, falha: string) {
    if (!os) return;
    setOcupado(true);
    try {
      await acao(os);
    } catch (e) {
      toast.error(`${falha}: ${mensagemDeErro(e)}`);
    } finally {
      setOcupado(false);
    }
  }

  const aoEnviar = () => {
    qc.invalidateQueries({ queryKey: ["sienge-enviados"] });
    qc.invalidateQueries({ queryKey: ["sienge-estados-os"] });
    qc.invalidateQueries({ queryKey: ["sienge-planejados", osId] });
    qc.invalidateQueries({ queryKey: ["substituicoes-prc"] });
  };

  // Linha do tempo: o que aconteceu com esta OS, do mais antigo ao mais novo.
  const eventos = useMemo(() => {
    if (!os) return [];
    const lista: { quando: string | null; texto: string; feito: boolean }[] = [{ quando: os.criado_em, texto: `${os.numero} gerada${os.venda_cv_id ? ` da reserva ${os.venda_cv_id}` : ""}`, feito: true }];
    lista.push({ quando: null, texto: os.pdf_salvo ? "PDF da OS guardado no registro" : "PDF ainda não guardado (use Reenviar PDF na lista)", feito: os.pdf_salvo });
    const estado = estados.data?.[os.numero];
    if (estado && (PRC_LIGADA || estado.estado === "enviado")) lista.push({ quando: estado.em, texto: estado.estado === "enviado" ? "PRC criada no Sienge, com a OS anexada" : `Envio da PRC: ${estado.estado === "erro" ? "erro" : "pendente"}${estado.motivo ? ` · ${estado.motivo}` : ""}`, feito: estado.estado === "enviado" });
    const docs = enviados.data ? titulosDaOS(enviados.data, os.numero) : { prc: [], nf: [] };
    if (docs.nf.length) lista.push({ quando: null, texto: `${docs.nf.length} ${docs.nf.length === 1 ? "NF criada" : "NFs criadas"} no Sienge`, feito: true });
    for (const [doc, p] of Object.entries(pagamentos.data ?? {})) {
      if (p.pago && docs.nf.includes(doc)) lista.push({ quando: p.dataPagamento, texto: `Baixa no Sienge: ${doc}`, feito: true });
    }
    if (os.status === "cancelada") lista.push({ quando: os.cancelado_em, texto: `Cancelada${os.motivo_cancelamento ? `: ${os.motivo_cancelamento}` : ""}`, feito: true });
    return lista;
  }, [os, estados.data, enviados.data, pagamentos.data]);

  if (consulta.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (!os || !r) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">Registro não encontrado.</p>
        <Button type="button" variant="outline" onClick={onVoltar}>
          Voltar aos registros
        </Button>
      </div>
    );
  }

  const v = d?.venda;
  const resumo = [
    { rotulo: "Total da OS", valor: formatarBRL(r.totalCentavos), pe: `${linhas.length} ${linhas.length === 1 ? "beneficiário" : "beneficiários"}` },
    { rotulo: "Pago", valor: formatarBRL(pagoCentavos), pe: r.totalNF ? `${r.pagos} de ${r.totalNF} NFs com baixa` : "Nenhuma NF no Sienge ainda" },
    { rotulo: "Vencimento", valor: planejados.data ? formatarData(planejados.data.vencimento) : "—", pe: ROTULO_ETAPA[r.etapa] },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-3.5">
        <button type="button" aria-label="Voltar aos registros" onClick={onVoltar} className="grid h-11 w-11 place-items-center rounded-xl border border-[#cfdcf0] bg-white text-navy hover:border-primary">
          <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
        <div className="mr-auto flex flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-primary">
            {os.venda_cv_id ? `Reserva ${os.venda_cv_id} · ` : ""}
            {os.numero} · {os.tipo === "premio" ? "Prêmio" : "Comissão"}
          </span>
          <h1 className="font-display text-2xl font-extrabold text-navy md:text-[28px]">{v?.cliente?.valor || os.numero}</h1>
          <span className="text-sm text-[#4a5b78]">
            {descreverVenda(d, os.venda_chave)}
            {v?.corretor?.valor ? ` · ${v.corretor.valor}` : ""}
          </span>
        </div>
        <span className={cn("rounded-full px-3 py-1 text-xs font-bold", gerada ? "bg-[#dbe9fc] text-[#1f4a8f]" : "bg-secondary text-muted-foreground")}>{ROTULO_ETAPA[r.etapa]}</span>
        <Button type="button" variant="outline" className="h-10 gap-1.5" disabled={ocupado} onClick={() => comPDF(abrirPDF, "Não foi possível abrir")}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> PDF da OS
        </Button>
        {gerada && (
          <Button type="button" variant="outline" className="h-10 gap-1.5 text-destructive hover:text-destructive" onClick={() => setCancelando(true)}>
            <Ban className="h-4 w-4" aria-hidden="true" /> Cancelar OS
          </Button>
        )}
      </header>

      <section aria-label="Resumo" className="flex flex-wrap items-center gap-x-10 gap-y-4 rounded-[20px] bg-navy px-6 py-5 text-white">
        {resumo.map((k) => (
          <div key={k.rotulo} className="flex flex-col gap-0.5">
            <span className="text-[13px] font-bold text-[#c9d8ef]">{k.rotulo}</span>
            <span className="font-display text-2xl font-extrabold">{k.valor}</span>
            <span className="text-xs text-[#c9d8ef]">{k.pe}</span>
          </div>
        ))}
        {PRC_LIGADA && admin && gerada && os.tipo === "comissao" && (
          <div className="ml-auto flex flex-wrap gap-2">
            {faltaPRC ? (
              <Button type="button" className="h-12 gap-2 rounded-xl bg-[#f5a40b] px-5 font-extrabold text-navy hover:bg-[#e69800]" onClick={() => setEnvio({ tipo: "prc" })}>
                <CloudUpload className="h-4 w-4" aria-hidden="true" /> Enviar PRC ao Sienge
              </Button>
            ) : (
              <Button type="button" className="h-12 gap-2 rounded-xl bg-[#f5a40b] px-5 font-extrabold text-navy hover:bg-[#e69800]" disabled={nfProntas.length === 0} onClick={() => setEnvio({ tipo: "nf" })}>
                <FileText className="h-4 w-4" aria-hidden="true" /> Enviar NF de todos{nfProntas.length ? ` (${nfProntas.length})` : ""}
              </Button>
            )}
          </div>
        )}
      </section>

      {!PRC_LIGADA && pisoLocal && gerada && os.tipo === "comissao" && <AprovacaoDaOS osId={os.id} temNF={nfCriadas.length > 0} />}

      {/* Logo abaixo do resumo: com a NF criada, é o próximo passo. */}
      {nfComPRC.length > 0 && <SubstituicoesPRC numeroOS={os.numero} documentosNF={nfComPRC} />}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section aria-label="Pagamentos por beneficiário" className="flex flex-col overflow-hidden rounded-[18px] border border-[#cfdcf0] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e3ebf7] p-5">
            <div>
              <h2 className="text-lg font-bold text-navy">Pagamentos</h2>
              <p className="text-sm text-muted-foreground">
                {!admin
                  ? "Situação no Sienge visível só para administradores."
                  : PRC_LIGADA
                    ? "A NF de cada pessoa é criada quando a nota chegar; o Sienge devolve se está pendente ou pago."
                    : "A NF sai em um título só por pessoa e empreendimento; o Sienge devolve se está pendente ou pago."}
              </p>
            </div>
          </div>
          {planejados.isError && <p className="px-5 pt-4 text-sm text-destructive">Não consegui conferir os títulos no Sienge: {mensagemDeErro(planejados.error)}</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="bg-[#f5f8fd] text-left text-[12.5px] text-[#4a5b78]">
                  <th className="px-5 py-3 font-bold">Beneficiário</th>
                  <th className="px-3 py-3 text-right font-bold">Valor</th>
                  {linhas.some((l) => l.situacao) && <th className="px-3 py-3 font-bold">Situação</th>}
                  {admin && gerada && <th className="px-5 py-3"><span className="sr-only">Ação</span></th>}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.chave} className="border-t border-[#eef2f8]">
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-navy">{l.nome || "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {l.rotulo}
                        {l.documento ? ` · ${l.documento}` : ""}
                      </div>
                      {l.pendencia && <div className="text-xs text-amber-800">{l.pendencia}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-right font-bold">{formatarBRL(l.valorCentavos)}</td>
                    {l.situacao && (
                      <td className="px-3 py-3.5">
                        <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", l.situacao.cor)}>{l.situacao.rotulo}</span>
                      </td>
                    )}
                    {admin && gerada && (
                      <td className="px-5 py-3.5 text-right">
                        {l.podeNF && l.documento && (
                          <Button type="button" variant="outline" className="h-9 gap-1.5" aria-label={`Enviar NF de ${l.nome}`} onClick={() => setEnvio({ tipo: "nf", documentos: [l.documento as string] })}>
                            <FileText className="h-4 w-4" aria-hidden="true" /> Enviar NF
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-label="Histórico" className="flex flex-col gap-4 rounded-[18px] border border-[#cfdcf0] bg-white p-5">
          <h2 className="text-lg font-bold text-navy">Histórico</h2>
          <ol className="flex flex-col gap-4">
            {eventos.map((e, i) => (
              <li key={i} className="flex gap-3">
                {e.feito ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : <CircleDot className="mt-0.5 h-5 w-5 shrink-0 text-[#a7b3c6]" aria-hidden="true" />}
                <div className="flex flex-col">
                  <span className={cn("text-sm font-semibold", e.feito ? "text-navy" : "text-muted-foreground")}>{e.texto}</span>
                  {e.quando && <span className="text-xs text-muted-foreground">{e.quando.length > 10 ? dataHora(e.quando) : formatarData(e.quando)}</span>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <DialogoEnvioSienge os={envio ? os : null} tipo={envio?.tipo} documentos={envio?.documentos} onFechar={() => setEnvio(null)} onEnviado={aoEnviar} />
      <DialogoMotivo
        aberto={cancelando}
        titulo={`Cancelar ${os.numero}`}
        descricao="A OS continua nos registros como cancelada, com o motivo. Depois disso, é possível gerar uma nova OS para a mesma venda."
        botao="Cancelar OS"
        ocupado={cancelar.isPending}
        onFechar={() => setCancelando(false)}
        onConfirmar={(motivo) => cancelar.mutate(motivo)}
      />
    </div>
  );
}
