import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, CloudUpload, Download, ExternalLink, FileText, FolderOpen, Hash, Loader2, MoreHorizontal, RefreshCw, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { DialogoEnvioSienge } from "@/components/comissoes/os/DialogoEnvioSienge";
import { DialogoMotivo } from "@/components/comissoes/os/DialogoMotivo";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { chamarComissoes } from "@/lib/comissoes/banco";
import type { TipoTitulo } from "@/lib/comissoes/cienge/documento";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { TipoRegra } from "@/lib/comissoes/motor/tipos";
import { abrirPDF, baixarPDF, reenviarPDF } from "@/lib/comissoes/os/acoesPDF";
import { cancelarOS, listarOS, type OrdemServico } from "@/lib/comissoes/os/emissao";
import { descreverVenda, registroDaOS, ROTULO_ETAPA, type EtapaRegistro, type Marcos, type Registro } from "@/lib/comissoes/os/registros";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { listarDocumentosEnviados, listarPagamentos } from "@/lib/comissoes/sienge/envioOS";
import { PRC_LIGADA } from "@/lib/comissoes/sienge/prc";

type Filtro = "todas" | EtapaRegistro;

type Props = {
  embutida?: boolean;
  /** Caixa "ID da reserva" no topo (só para quem lança): começa a nova comissão ou prêmio por ela. */
  onBuscarReserva?: (idreserva: string, tipo: TipoRegra) => void;
  /** Abre o registro de uma OS. */
  onAbrir?: (osId: string) => void;
};

const MARCOS: { chave: keyof Marcos; rotulo: string }[] = [
  { chave: "os", rotulo: "OS" },
  { chave: "prc", rotulo: "PRC" },
  { chave: "nf", rotulo: "NF" },
  { chave: "pago", rotulo: "Pago" },
];

const COR_ETAPA: Record<EtapaRegistro, string> = {
  "a-enviar": "bg-[#eef4fc] text-[#1f4a8f]",
  "no-sienge": "bg-[#dbe9fc] text-[#1f4a8f]",
  paga: "bg-emerald-100 text-emerald-800",
  cancelada: "bg-secondary text-muted-foreground",
};

/** Barra das etapas (OS, PRC quando ligada, NF, pago), com o rótulo de cada uma para leitores de tela. */
function BarraEtapas({ marcos, apagada }: { marcos: Marcos; apagada?: boolean }) {
  const etapas = MARCOS.filter((m) => PRC_LIGADA || m.chave !== "prc");
  const feitas = etapas.filter((m) => marcos[m.chave]).map((m) => m.rotulo);
  return (
    <div role="img" aria-label={`Etapas concluídas: ${feitas.join(", ") || "nenhuma"}`} className="flex w-full max-w-[220px] gap-1">
      {etapas.map((m) => (
        <div key={m.chave} className="flex flex-1 flex-col gap-1">
          <span className={cn("h-1.5 rounded-full", marcos[m.chave] ? (apagada ? "bg-[#a7b3c6]" : "bg-primary") : "bg-[#dfe7f3]")} />
          <span className={cn("text-[10.5px] font-semibold", marcos[m.chave] ? "text-[#1f4a8f]" : "text-[#8a98b0]")}>{m.rotulo}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Registros de comissão: uma linha por OS gerada, com a reserva e a situação entre o simulador e o Sienge. No topo, a caixa do
 * ID da reserva começa uma nova comissão ou prêmio. Cada linha abre o registro e tem o menu de ações.
 */
export default function Historico({ embutida = false, onBuscarReserva, onAbrir }: Props = {}) {
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [cancelando, setCancelando] = useState<OrdemServico | null>(null);
  const [envio, setEnvio] = useState<{ os: OrdemServico; tipo: TipoTitulo } | null>(null);
  const { enviar: admin } = useAcessoComissoes();
  const [reserva, setReserva] = useState("");
  const [tipoNovo, setTipoNovo] = useState<TipoRegra>("comissao");
  const enviados = useQuery({ queryKey: ["sienge-enviados"], queryFn: listarDocumentosEnviados, enabled: admin });
  const pagamentos = useQuery({ queryKey: ["sienge-pagamentos"], queryFn: listarPagamentos });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [lendoPagamentos, setLendoPagamentos] = useState(false);
  const consulta = useQuery({ queryKey: ["os", "todos", "", ""], queryFn: () => listarOS() });

  const registros = useMemo(
    () => (consulta.data ?? []).map((os) => registroDaOS(os, enviados.data, pagamentos.data ?? {})),
    [consulta.data, enviados.data, pagamentos.data],
  );

  const linhas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return registros.filter((r) => {
      if (filtro !== "todas" && r.etapa !== filtro) return false;
      if (!termo) return true;
      const v = r.dados?.venda;
      return [r.os.numero, descreverVenda(r.dados, r.os.venda_chave), v?.cliente?.valor, v?.imobiliaria?.valor, v?.corretor?.valor, r.os.venda_cv_id ?? ""]
        .filter(Boolean)
        .some((t) => String(t).toLowerCase().includes(termo));
    });
  }, [registros, filtro, busca]);

  const contagem = (f: Filtro) => (f === "todas" ? registros.length : registros.filter((r) => r.etapa === f).length);
  const FILTROS: { id: Filtro; rotulo: string }[] = [
    { id: "todas", rotulo: "Todas" },
    { id: "a-enviar", rotulo: "A enviar" },
    { id: "no-sienge", rotulo: "No Sienge" },
    { id: "paga", rotulo: "Pagas" },
    { id: "cancelada", rotulo: "Canceladas" },
  ];

  /** Lê no Sienge a baixa dos títulos já enviados (só leitura no Sienge). */
  async function atualizarPagamentos() {
    setLendoPagamentos(true);
    try {
      const r = await chamarComissoes<{ consultados: number; erros: string[] }>("/pagamentos");
      if (r.erros.length) toast.warning(`${r.consultados} título(s) consultado(s). ${r.erros.slice(0, 3).join(" · ")}`);
      else toast.success(r.consultados ? `${r.consultados} título(s) consultado(s) no Sienge.` : "Nenhum título em aberto para consultar.");
      qc.invalidateQueries({ queryKey: ["sienge-pagamentos"] });
    } catch (e) {
      toast.error(`Não foi possível consultar os pagamentos: ${mensagemDeErro(e)}`);
    } finally {
      setLendoPagamentos(false);
    }
  }

  const atualizar = () => qc.invalidateQueries({ queryKey: ["os"] });
  const atualizarEnvios = () => {
    qc.invalidateQueries({ queryKey: ["sienge-enviados"] });
    qc.invalidateQueries({ queryKey: ["sienge-estados-os"] });
  };

  async function comPDF(os: OrdemServico, acao: (os: OrdemServico) => Promise<void>, falha: string, sucesso?: string) {
    setOcupado(os.id);
    try {
      await acao(os);
      if (sucesso) {
        toast.success(sucesso);
        atualizar();
      }
    } catch (e) {
      toast.error(`${falha}: ${mensagemDeErro(e)}`);
    } finally {
      setOcupado(null);
    }
  }

  const cancelar = useMutation({
    mutationFn: ({ id, motivo }: { id: string; motivo: string }) => cancelarOS(id, motivo),
    onSuccess: (os) => {
      toast.success(`${os.numero} cancelada.`);
      setCancelando(null);
      atualizar();
    },
    onError: (e) => toast.error(`Não foi possível cancelar: ${mensagemDeErro(e)}`),
  });

  return (
    <div className={cn("flex flex-col gap-6", !embutida && "p-6 md:p-8")}>
      {onBuscarReserva && (
        <section aria-label="Nova comissão" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[18px] border border-[#cfdcf0] bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-navy">Nova {tipoNovo === "premio" ? "premiação" : "comissão"}</h2>
            <label htmlFor="reg-reserva" className="text-[13px] text-muted-foreground">
              Informe o ID da reserva para puxar a venda do CV.
            </label>
          </div>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reserva.trim()) onBuscarReserva(reserva.trim(), tipoNovo);
            }}
          >
            <div role="group" aria-label="Tipo" className="flex gap-1 rounded-full bg-[#eef4fc] p-1">
              {(["comissao", "premio"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tipoNovo === t}
                  onClick={() => setTipoNovo(t)}
                  className={cn("h-8 rounded-full px-3.5 text-[13px] font-bold", tipoNovo === t ? "bg-white text-navy shadow-sm" : "text-[#4a5b78] hover:text-navy")}
                >
                  {t === "comissao" ? "Comissão" : "Prêmio"}
                </button>
              ))}
            </div>
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input id="reg-reserva" inputMode="numeric" autoComplete="off" className="h-10 w-48 pl-9 tabular-nums" value={reserva} onChange={(e) => setReserva(e.target.value)} placeholder="ID da reserva" />
            </div>
            <Button type="submit" disabled={!reserva.trim()} className="h-10 gap-2 px-4">
              <Search className="h-4 w-4" aria-hidden="true" /> Buscar
            </Button>
          </form>
        </section>
      )}

      <section aria-label="Registros" className="flex flex-col overflow-hidden rounded-[18px] border border-[#cfdcf0] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e3ebf7] p-4">
          <div role="group" aria-label="Filtrar por etapa" className="flex flex-wrap gap-1 rounded-full bg-[#eef4fc] p-1">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filtro === f.id}
                onClick={() => setFiltro(f.id)}
                className={cn("inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold", filtro === f.id ? "bg-white text-navy shadow-sm" : "text-[#4a5b78] hover:text-navy")}
              >
                {f.rotulo}
                <span className="rounded-full bg-[#142340]/10 px-1.5 text-[11px]">{contagem(f.id)}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input aria-label="Buscar" className="h-10 w-64 pl-9" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Reserva, cliente, OS, corretor" />
            </div>
            {admin && (
              <Button type="button" variant="outline" className="h-10 gap-2" disabled={lendoPagamentos} onClick={atualizarPagamentos}>
                {lendoPagamentos ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                Atualizar pagamentos
              </Button>
            )}
          </div>
        </div>

        {consulta.isLoading && <p className="p-5 text-sm text-muted-foreground">Carregando…</p>}
        {consulta.isError && <p className="p-5 text-sm text-destructive">Não foi possível carregar os registros: {mensagemDeErro(consulta.error)}</p>}
        {consulta.isSuccess && linhas.length === 0 && <p className="p-5 text-sm text-muted-foreground">Nenhum registro encontrado.</p>}

        {linhas.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="bg-[#f5f8fd] text-left text-[12.5px] text-[#4a5b78]">
                  <th className="px-5 py-3 font-bold">Reserva · OS</th>
                  <th className="px-3 py-3 font-bold">Cliente e venda</th>
                  <th className="px-3 py-3 text-right font-bold">Total</th>
                  <th className="px-3 py-3 font-bold">Situação</th>
                  <th className="px-5 py-3">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((r) => (
                  <LinhaRegistro
                    key={r.os.id}
                    r={r}
                    admin={admin}
                    ocupado={ocupado === r.os.id}
                    onAbrir={onAbrir}
                    onAbrirPDF={() => comPDF(r.os, abrirPDF, "Não foi possível abrir")}
                    onBaixar={() => comPDF(r.os, baixarPDF, "Não foi possível baixar")}
                    onReenviar={() => comPDF(r.os, reenviarPDF, "Não foi possível reenviar", `PDF da ${r.os.numero} salvo no histórico.`)}
                    onEnviar={(tipo) => setEnvio({ os: r.os, tipo })}
                    onCancelar={() => setCancelando(r.os)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DialogoEnvioSienge os={envio?.os ?? null} tipo={envio?.tipo} onFechar={() => setEnvio(null)} onEnviado={atualizarEnvios} />
      <DialogoMotivo
        aberto={cancelando !== null}
        titulo={`Cancelar ${cancelando?.numero ?? ""}`}
        descricao="A OS continua nos registros como cancelada, com o motivo. Depois disso, é possível gerar uma nova OS para a mesma venda."
        botao="Cancelar OS"
        ocupado={cancelar.isPending}
        onFechar={() => setCancelando(null)}
        onConfirmar={(motivo) => cancelando && cancelar.mutate({ id: cancelando.id, motivo })}
      />
    </div>
  );
}

function LinhaRegistro({
  r,
  admin,
  ocupado,
  onAbrir,
  onAbrirPDF,
  onBaixar,
  onReenviar,
  onEnviar,
  onCancelar,
}: {
  r: Registro;
  admin: boolean;
  ocupado: boolean;
  onAbrir?: (id: string) => void;
  onAbrirPDF: () => void;
  onBaixar: () => void;
  onReenviar: () => void;
  onEnviar: (tipo: TipoTitulo) => void;
  onCancelar: () => void;
}) {
  const { os, dados } = r;
  const gerada = os.status === "gerada";
  const v = dados?.venda;
  return (
    <tr className={cn("border-t border-[#eef2f8]", !gerada && "text-muted-foreground")}>
      <td className="px-5 py-3.5">
        <div className="font-extrabold text-navy">{os.venda_cv_id ? `Reserva ${os.venda_cv_id}` : "Sem reserva"}</div>
        <div className="text-xs text-muted-foreground">
          <span>{os.numero}</span> · {os.tipo === "premio" ? "Prêmio" : "Comissão"} · {new Date(os.criado_em).toLocaleDateString("pt-BR")}
        </div>
      </td>
      <td className="px-3 py-3.5">
        <div className="font-semibold">{v?.cliente?.valor}</div>
        <div className="text-xs text-muted-foreground">{descreverVenda(dados, os.venda_chave)}</div>
        {v?.corretor?.valor && <div className="text-xs text-muted-foreground">{v.corretor.valor}</div>}
      </td>
      <td className="whitespace-nowrap px-3 py-3.5 text-right font-bold">{dados ? formatarBRL(r.totalCentavos) : "—"}</td>
      <td className="px-3 py-3.5">
        <div className="flex flex-col items-start gap-1.5">
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", COR_ETAPA[r.etapa])}>
            {r.etapa === "no-sienge" && r.totalNF > 0 ? `No Sienge · ${r.pagos} de ${r.totalNF} pagos` : ROTULO_ETAPA[r.etapa]}
          </span>
          {gerada && <BarraEtapas marcos={r.marcos} />}
          {!gerada && os.motivo_cancelamento && <span className="text-xs">Motivo: {os.motivo_cancelamento}</span>}
          {gerada && !os.pdf_salvo && <span className="text-xs font-medium text-amber-800">PDF não salvo</span>}
        </div>
      </td>
      <td className="px-5 py-3.5">
        <div className="flex justify-end gap-1.5">
          {onAbrir && (
            <Button type="button" variant="outline" className="h-10 gap-1.5" aria-label={`Abrir a ${os.numero}`} onClick={() => onAbrir(os.id)}>
              <FolderOpen className="h-4 w-4" aria-hidden="true" /> Abrir
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" className="h-10 gap-1" aria-label={`Ações da ${os.numero}`} disabled={ocupado}>
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" /> Ações
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={onAbrirPDF}>
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" /> Abrir PDF
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onBaixar}>
                <Download className="mr-2 h-4 w-4" aria-hidden="true" /> Baixar PDF
              </DropdownMenuItem>
              {gerada && !os.pdf_salvo && (
                <DropdownMenuItem onSelect={onReenviar}>
                  <Upload className="mr-2 h-4 w-4" aria-hidden="true" /> Reenviar PDF
                </DropdownMenuItem>
              )}
              {PRC_LIGADA && gerada && admin && os.tipo === "comissao" && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => onEnviar("prc")}>
                    <CloudUpload className="mr-2 h-4 w-4" aria-hidden="true" /> Enviar PRC ao Sienge
                  </DropdownMenuItem>
                  {r.marcos.prc && (
                    <DropdownMenuItem onSelect={() => onEnviar("nf")}>
                      <FileText className="mr-2 h-4 w-4" aria-hidden="true" /> Enviar NF ao Sienge
                    </DropdownMenuItem>
                  )}
                </>
              )}
              {gerada && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onCancelar}>
                    <Ban className="mr-2 h-4 w-4" aria-hidden="true" /> Cancelar OS
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  );
}
