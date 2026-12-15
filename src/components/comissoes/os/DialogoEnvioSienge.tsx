import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CloudUpload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { documentoPRCdaNF, type TipoTitulo } from "@/lib/comissoes/cienge/documento";
import { diaParaOS, enviarTituloSienge, listarDocumentosEnviados, prepararEnvioOS, registrarEstadoOS, type PreparoOS, type ResultadoTitulo } from "@/lib/comissoes/sienge/envioOS";
import { formatarData } from "@/lib/comissoes/sienge/data";
import { PRC_LIGADA } from "@/lib/comissoes/sienge/prc";
import { pedirSubstituicao } from "@/lib/comissoes/sienge/substituicao";
import type { OrdemServico } from "@/lib/comissoes/os/emissao";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { cn } from "@/lib/utils";

type Props = {
  os: OrdemServico | null;
  onFechar: () => void;
  /** NF (padrão enquanto a PRC está desligada) ou PRC. Com a PRC ligada, a NF exige a PRC desta OS já enviada. */
  tipo?: TipoTitulo;
  /** Chamado depois de um envio com resultado (para recarregar o Histórico). */
  onEnviado?: () => void;
};

const hojeISO = () => new Date().toISOString().slice(0, 10);
const documentoDe = (t: { payload: unknown }) => String((t.payload as { documentNumber?: string }).documentNumber ?? "");

/**
 * Estado do envio de UMA OS ao Sienge, um título por beneficiário. PRC (previsão, no Contas a Pagar) ou NF (definitivo, só
 * depois da PRC). O vencimento vem da regra. `documentos` limita o envio a alguns títulos (ex.: a NF de um só beneficiário).
 * Cada título já enviado não é repetido. O estado de PRC fica registrado na OS.
 */
export function useEnvioSienge(os: OrdemServico | null, tipo: TipoTitulo, onEnviado?: () => void, documentos?: string[]) {
  const [preparo, setPreparo] = useState<PreparoOS | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultados, setResultados] = useState<ResultadoTitulo[]>([]);

  const snapshot = os?.snapshot as unknown as DadosOS | undefined;
  const reservaCv = os?.venda_cv_id ?? "";
  const rotulo = tipo === "nf" ? "NF" : "PRC";
  const filtro = documentos?.join("|") ?? "";

  async function conferir() {
    if (!os || !snapshot) return;
    setCarregando(true);
    setErro(null);
    try {
      const dia = await diaParaOS(os.regra_id ?? null);
      const previsto = await prepararEnvioOS(snapshot, { numero: os.numero, reservaCv, diaPagamento: dia, hoje: hojeISO(), tipo });
      let titulos = previsto.titulos;
      let bloqueios = previsto.bloqueios;
      if (tipo === "nf" && PRC_LIGADA) {
        // NF: só o beneficiário cuja PRC já está no Sienge. Os outros viram bloqueio, para não criar uma NF sem a previsão.
        const enviados = await listarDocumentosEnviados();
        titulos = previsto.titulos.filter((t) => enviados.has(documentoPRCdaNF(documentoDe(t))));
        const semPRC = previsto.titulos.filter((t) => !titulos.includes(t)).map((t) => `${t.credores[0]?.rotulo ?? "Título"} (${t.credores[0]?.nome ?? ""}): PRC ainda não enviada.`);
        bloqueios = [...bloqueios, ...semPRC];
      }
      if (documentos) titulos = titulos.filter((t) => documentos.includes(documentoDe(t)));
      setPreparo({ ...previsto, titulos, bloqueios });
    } catch (e) {
      setPreparo(null);
      setErro(e instanceof Error ? e.message : `Não consegui preparar as ${rotulo}.`);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    if (os) {
      setResultados([]);
      setConfirmando(false);
      void conferir();
    } else {
      setPreparo(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [os?.id, tipo, filtro]);

  async function enviar() {
    if (!preparo || !os) return;
    setEnviando(true);
    setResultados([]);
    const novos: ResultadoTitulo[] = [];
    try {
      // Só há o que substituir quando a PRC daquela pessoa está no Sienge (OS antigas, de antes de desligar a PRC).
      const noSienge = tipo === "nf" ? await listarDocumentosEnviados() : new Set<string>();
      for (const t of preparo.titulos) {
        const r = await enviarTituloSienge(t);
        // NF criada: a PRC da mesma pessoa entra na fila para o robô baixar por substituição.
        if (r.ok && tipo === "nf" && noSienge.has(documentoPRCdaNF(r.documento))) {
          await pedirSubstituicao({
            documentoPRC: documentoPRCdaNF(r.documento),
            documentoNF: r.documento,
            numeroOS: os.numero,
            beneficiario: t.credores[0]?.nome ?? "",
            valorCentavos: Math.round(((t.payload as { totalInvoiceAmount?: number }).totalInvoiceAmount ?? 0) * 100),
          }).catch((e) => {
            // A NF já existe no Sienge: a falha da fila não a desfaz, só precisa aparecer.
            r.mensagem = `${r.mensagem} A substituição da PRC não entrou na fila (${(e as Error).message}): use "Pedir substituição" no registro da OS.`;
          });
        }
        novos.push(r);
        setResultados([...novos]);
        if (!r.ok) break; // para no primeiro erro: os demais dependem de conferência
      }
      if (tipo === "prc") {
        const tudoOk = novos.length > 0 && novos.every((r) => r.ok) && novos.length === preparo.titulos.length;
        await registrarEstadoOS(os.numero, tudoOk ? { estado: "enviado", titulos: novos } : { estado: "erro", motivo: novos.find((r) => !r.ok)?.mensagem ?? "Nenhum título foi enviado.", titulos: novos });
      }
    } finally {
      setEnviando(false);
      setConfirmando(false);
      onEnviado?.();
    }
    await conferir();
  }

  const total = (preparo?.titulos ?? []).reduce((s, t) => s + ((t.payload as { totalInvoiceAmount?: number }).totalInvoiceAmount ?? 0), 0);
  const enviouTudo = resultados.length > 0 && resultados.every((r) => r.ok) && (preparo?.titulos.length ?? 0) === 0;

  return { preparo, carregando, erro, confirmando, setConfirmando, enviando, resultados, enviar, total, rotulo, enviouTudo };
}

type Envio = ReturnType<typeof useEnvioSienge>;

/** Vencimento, bloqueios, títulos a criar, resultados e a confirmação: o miolo comum do diálogo e do passo 4. */
export function CorpoEnvioSienge({ e }: { e: Envio }) {
  const { preparo, erro, resultados, confirmando, total, rotulo, carregando } = e;
  return (
    <div className="flex flex-col gap-3">
      {carregando && !preparo && <p className="text-sm text-muted-foreground">Conferindo os títulos…</p>}
      {preparo && (
        <p className="rounded-lg bg-secondary p-3 text-sm">
          Vencimento: <strong>{formatarData(preparo.vencimento)}</strong> (definido pela regra; 1 parcela)
        </p>
      )}

      {erro && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {erro}
        </div>
      )}

      {preparo && preparo.bloqueios.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="mb-1 font-medium">Não dá para enviar estes títulos ainda</p>
          <ul className="list-disc pl-5">
            {preparo.bloqueios.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}

      {preparo && preparo.jaEnviados.length > 0 && (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Já enviados antes (não serão reenviados): {preparo.jaEnviados.join(", ")}</p>
      )}

      {preparo && preparo.titulos.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Credor</th>
                <th className="py-2 pr-3 font-medium">Código Sienge</th>
                <th className="py-2 pr-3 font-medium">Documento</th>
                <th className="py-2 text-right font-medium">Valor</th>
              </tr>
            </thead>
            <tbody>
              {preparo.titulos.map((t) => {
                const p = t.payload as { creditorId?: number; documentNumber?: string; totalInvoiceAmount?: number };
                return (
                  <tr key={p.documentNumber} className="border-b last:border-0">
                    <td className="py-2 pr-3">{t.credores[0]?.nome}</td>
                    <td className="py-2 pr-3">{p.creditorId}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{p.documentNumber}</td>
                    <td className="py-2 text-right font-medium">{formatarBRL(Math.round((p.totalInvoiceAmount ?? 0) * 100))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {resultados.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {resultados.map((r) => (
            <li key={r.documento} className={r.ok ? "flex items-start gap-2 text-emerald-800" : "flex items-start gap-2 text-destructive"}>
              {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>
                {r.documento}: {r.mensagem}
              </span>
            </li>
          ))}
        </ul>
      )}

      {confirmando && preparo && (
        <div className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-[#142340]">
          <p>
            Vou criar <strong>{preparo.titulos.length}</strong> {preparo.titulos.length === 1 ? rotulo : `${rotulo}s`} no Sienge, total <strong>{formatarBRL(Math.round(total * 100))}</strong>, com vencimento em {formatarData(preparo.vencimento)}. Confirma?
          </p>
        </div>
      )}
    </div>
  );
}

/** Botão de enviar, que vira "Confirmar e criar" no segundo clique. */
export function BotaoEnvioSienge({ e, className }: { e: Envio; className?: string }) {
  const { preparo, confirmando, setConfirmando, enviando, carregando, enviar, rotulo } = e;
  if (!confirmando)
    return (
      <Button type="button" className={className} disabled={!preparo || preparo.titulos.length === 0 || enviando || carregando} onClick={() => setConfirmando(true)}>
        <CloudUpload className="mr-1 h-4 w-4" aria-hidden="true" /> Enviar {rotulo} ao Sienge
      </Button>
    );
  return (
    <Button type="button" className={className} disabled={enviando} onClick={enviar}>
      {enviando ? "Enviando…" : `Confirmar e criar a ${rotulo}`}
    </Button>
  );
}

/** Envio ao Sienge dentro da página (passo 4 da nova comissão), com os mesmos passos do diálogo. */
export function PainelEnvioSienge({ os, tipo = PRC_LIGADA ? "prc" : "nf", onEnviado, extra }: { os: OrdemServico; tipo?: TipoTitulo; onEnviado?: () => void; extra?: ReactNode }) {
  const e = useEnvioSienge(os, tipo, onEnviado);
  return (
    <section aria-label={`Envio da ${e.rotulo} ao Sienge`} className="flex flex-col gap-4 rounded-[18px] border bg-card p-5">
      <div>
        <h2 className="text-lg font-bold text-navy">
          {e.preparo ? `${e.preparo.titulos.length} ${e.preparo.titulos.length === 1 ? e.rotulo : `${e.rotulo}s`} a criar no Contas a Pagar` : `Títulos de ${e.rotulo}`}
        </h2>
        <p className="text-sm text-muted-foreground">Uma por beneficiário, com o PDF da OS anexado. A NF de cada um é criada depois, no registro, quando chegar a nota.</p>
      </div>
      <CorpoEnvioSienge e={e} />
      <div className={cn("flex flex-wrap items-center justify-end gap-3 rounded-xl p-4", e.confirmando ? "bg-amber-50" : "bg-navy text-white")}>
        <span className={cn("mr-auto text-sm", e.confirmando ? "text-[#142340]" : "text-[#c9d8ef]")}>Cada envio é real e só pode ser cancelado no próprio Sienge.</span>
        {extra}
        {e.confirmando && (
          <Button type="button" variant="outline" className="h-11" disabled={e.enviando} onClick={() => e.setConfirmando(false)}>
            Voltar
          </Button>
        )}
        <BotaoEnvioSienge e={e} className="h-11" />
      </div>
    </section>
  );
}

/**
 * Envia ao Sienge os títulos de UMA OS gerada, um por beneficiário. Só administradores. Confere antes, mostra o que será criado,
 * pede confirmação e envia um por um, parando no primeiro erro.
 */
export function DialogoEnvioSienge({ os, onFechar, tipo = PRC_LIGADA ? "prc" : "nf", onEnviado, documentos }: Props & { documentos?: string[] }) {
  const e = useEnvioSienge(os, tipo, onEnviado, documentos);
  return (
    <Dialog open={os !== null} onOpenChange={(o) => !o && !e.enviando && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            Enviar {e.rotulo} ao Sienge · {os?.numero}
          </DialogTitle>
          <DialogDescription>
            {tipo === "nf"
              ? `Cria a NF (título definitivo) no Contas a Pagar do Sienge, um por beneficiário${PRC_LIGADA ? ", só para quem já tem PRC enviada" : ""}. Cada envio é real e só pode ser cancelado no próprio Sienge.`
              : "Cria a PRC (previsão de comissão) no Contas a Pagar do Sienge, um título por beneficiário. O título de NF, definitivo, é criado depois, no registro da comissão. Cada envio é real e só pode ser cancelado no próprio Sienge."}
          </DialogDescription>
        </DialogHeader>
        <CorpoEnvioSienge e={e} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={e.enviando} onClick={onFechar}>
            Fechar
          </Button>
          <BotaoEnvioSienge e={e} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
