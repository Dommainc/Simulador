import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CloudUpload, RefreshCw } from "lucide-react";
import { descreverEnvioCV } from "@/lib/comissoes/config/definicoes";
import { lerEnvioCV } from "@/lib/comissoes/config/repositorio";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import type { ReservaCV } from "@/lib/comissoes/cv/mapear";
import { criarComissaoV3, lerComissoesV3 } from "@/lib/comissoes/cv/cliente";
import {
  compararComCV,
  linhasParaCV,
  payloadDaLinha,
  ROTULO_PARA,
  type ComissaoNoCV,
  type LinhaComparada,
  type ResultadoCriacao,
} from "@/lib/comissoes/cv/comissoes-cv";

const chaveDe = (l: { para: string; quem: string }) => `${l.para}|${l.quem}`;

const ROTULO_SITUACAO = {
  nova: { texto: "Será criada no CV", classe: "bg-primary/10 text-primary" },
  igual: { texto: "Já está no CV", classe: "bg-emerald-100 text-emerald-800" },
  diferente: { texto: "Valor diferente no CV: não será enviada", classe: "bg-amber-100 text-amber-900" },
} as const;

type Props = { idReserva: string; dados: DadosOS; comissoesCV: ReservaCV[] };

/**
 * Passa as comissões calculadas pela regra para a reserva no CV. Fluxo: conferir o que o CV já tem → revisar a lista →
 * confirmar → enviar uma a uma → ler de volta. Nada é enviado sem a confirmação, e quem já está no CV não é duplicado.
 */
export function PainelCV({ idReserva, dados, comissoesCV }: Props) {
  const [existentes, setExistentes] = useState<ComissaoNoCV[] | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultados, setResultados] = useState<Record<string, ResultadoCriacao>>({});

  // Parâmetros de envio (aba CV de Configurações). Sem lê-los, não envia: valeriam padrões diferentes do configurado.
  const envioQ = useQuery({ queryKey: ["envio-cv"], queryFn: lerEnvioCV });
  const envio = envioQ.data;

  const { linhas, semId } = useMemo(() => linhasParaCV(dados, comissoesCV), [dados, comissoesCV]);
  const comparadas: LinhaComparada[] = useMemo(() => (existentes ? compararComCV(linhas, existentes) : []), [linhas, existentes]);
  const novas = comparadas.filter((l) => l.situacao === "nova" && !resultados[chaveDe(l)]?.ok);
  const totalNovas = novas.reduce((s, l) => s + l.valorCentavos, 0);

  async function conferir() {
    setConferindo(true);
    setErro(null);
    try {
      setExistentes(await lerComissoesV3(idReserva));
    } catch (e) {
      setExistentes(null);
      setErro(e instanceof Error ? e.message : "Não foi possível ler as comissões da reserva no CV.");
    } finally {
      setConferindo(false);
    }
  }

  async function enviar() {
    if (!envio) return;
    setEnviando(true);
    setErro(null);
    const descricao = `Domma Pay · ${dados.regra.nome}`;
    const novosResultados: Record<string, ResultadoCriacao> = { ...resultados };
    try {
      for (const l of novas) {
        let r: ResultadoCriacao;
        try {
          r = await criarComissaoV3(idReserva, payloadDaLinha(l, { tipo: dados.tipo, descricao: `${descricao} · ${l.rotulo}` }, envio));
        } catch (e) {
          r = { ok: false, status: 0, id: null, mensagem: e instanceof Error ? e.message : "Não foi possível falar com o CV." };
        }
        novosResultados[chaveDe(l)] = r;
        setResultados({ ...novosResultados });
        // Sem permissão ou fora do ar: as próximas dariam o mesmo erro; para aqui.
        if (!r.ok && (r.status === 403 || r.status === 0)) break;
      }
    } finally {
      setEnviando(false);
      setConfirmando(false);
    }
    await conferir();
  }

  const falhas = Object.values(resultados).filter((r) => !r.ok);

  return (
    <section className="flex flex-col gap-4 painel p-5" aria-label="Aplicar no CV">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Aplicar no CV (reserva {idReserva})</h2>
        <Button type="button" variant="outline" className="h-10" disabled={conferindo || enviando} onClick={conferir}>
          <RefreshCw className={cn("mr-2 h-4 w-4", conferindo && "animate-spin")} aria-hidden="true" />
          {conferindo ? "Conferindo…" : existentes ? "Conferir de novo" : "Conferir com o CV"}
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">
        Envia ao CV as comissões calculadas pela regra ({dados.regra.nome}). Primeiro confira o que a reserva já tem; só entram as pessoas que ainda não estão lá.
      </p>

      {erro && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {erro}
        </div>
      )}

      {existentes && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="p-2 font-medium">Papel</th>
                  <th className="p-2 font-medium">Pessoa</th>
                  <th className="p-2 font-medium">Entra no CV como</th>
                  <th className="p-2 text-right font-medium">Pela regra</th>
                  <th className="p-2 text-right font-medium">No CV hoje</th>
                  <th className="p-2 font-medium">Situação</th>
                </tr>
              </thead>
              <tbody>
                {comparadas.map((l) => {
                  const r = resultados[chaveDe(l)];
                  const noCv = l.noCv.reduce((s, e) => s + e.valorCentavos, 0);
                  return (
                    <tr key={chaveDe(l)} className="border-t align-top">
                      <td className="p-2">{l.rotulo}</td>
                      <td className="p-2">{l.nome || <span className="text-amber-800">(sem nome)</span>}</td>
                      <td className="p-2 text-muted-foreground">{ROTULO_PARA[l.para] ?? l.para}</td>
                      <td className="p-2 text-right font-medium">{formatarBRL(l.valorCentavos)}</td>
                      <td className="p-2 text-right text-muted-foreground">{l.noCv.length > 0 ? formatarBRL(noCv) : "—"}</td>
                      <td className="p-2">
                        {r?.ok ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Criada no CV{r.id ? ` (nº ${r.id})` : ""}
                          </span>
                        ) : (
                          <span className={cn("rounded-full px-2.5 py-0.5 text-xs", ROTULO_SITUACAO[l.situacao].classe)}>{ROTULO_SITUACAO[l.situacao].texto}</span>
                        )}
                        {r && !r.ok && <p className="mt-1 text-xs text-destructive">{r.mensagem}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {semId.length > 0 && (
            <div className="rounded-lg border border-dashed border-amber-400 bg-amber-50/50 p-3 text-sm text-amber-900">
              <p className="mb-1 font-medium">Não dá para enviar estas pessoas ao CV</p>
              <ul className="list-disc pl-5">
                {semId.map((s) => (
                  <li key={`${s.papel}-${s.nome}`}>
                    {s.rotulo}
                    {s.nome ? ` (${s.nome})` : ""}, {formatarBRL(s.valorCentavos)}: {s.motivo} Escolha a pessoa do CV no bloco "Beneficiários".
                  </li>
                ))}
              </ul>
            </div>
          )}

          {linhas.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma comissão da regra para enviar nesta venda.</p>}

          <div className="flex flex-col gap-1 border-t pt-4">
            <p className="text-sm font-medium">Como cada comissão é cadastrada no CV</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{envio ? descreverEnvioCV(envio) : envioQ.isError ? "Não consegui ler as configurações de envio." : "Lendo as configurações de envio…"}</p>
            <p className="text-xs text-muted-foreground">Esses valores vêm de Configurações › CV.</p>
          </div>
          {envioQ.isError && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Não consegui ler as configurações de envio ao CV, então o envio está bloqueado. Recarregue a página e tente de novo.
            </div>
          )}

          <Button type="button" className="h-12 text-base" disabled={novas.length === 0 || enviando || !envio} onClick={() => setConfirmando(true)}>
            <CloudUpload className="mr-2 h-5 w-5" aria-hidden="true" />
            {novas.length === 0 ? "Nada novo para enviar" : `Enviar ${novas.length} ${novas.length === 1 ? "comissão" : "comissões"} ao CV`}
          </Button>
          {falhas.length > 0 && !enviando && <p className="text-xs text-muted-foreground">{falhas.length} {falhas.length === 1 ? "linha não foi criada" : "linhas não foram criadas"}. Corrija e envie de novo: o que já está no CV não é duplicado.</p>}
        </>
      )}

      <Dialog open={confirmando} onOpenChange={(aberto) => !aberto && !enviando && setConfirmando(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enviar comissões ao CV?</DialogTitle>
            <DialogDescription>
              Isso grava de verdade na reserva {idReserva} do CV, que alimenta a pagadoria. Não há como desfazer pelo sistema.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-1 text-sm">
            {novas.map((l) => (
              <li key={chaveDe(l)} className="flex justify-between gap-3">
                <span>
                  {l.rotulo}
                  {l.nome ? `, ${l.nome}` : ""}
                </span>
                <span className="font-medium">{formatarBRL(l.valorCentavos)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm">
            Total: <strong>{formatarBRL(totalNovas)}</strong>. Pagadoria: {envio?.enviarPagadoria ? "sim" : "não"}. ERP: {envio?.enviarErp ? "sim (o CV pode enviar ao Sienge)" : "não"}.
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={enviando} onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={enviando} onClick={enviar}>
              {enviando ? "Enviando…" : "Confirmar e enviar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
