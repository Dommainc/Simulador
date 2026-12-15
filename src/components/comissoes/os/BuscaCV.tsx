import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buscarVenda, ErroCV, type Etapa, type PedidoVenda, type ResultadoVenda } from "@/lib/comissoes/cv/cliente";
import type { EstadoBusca, ResumoBusca } from "@/lib/comissoes/os/rascunho";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { mascararDados } from "@/lib/comissoes/cv/pessoas";

type Props = {
  onResultado: (r: ResultadoVenda) => void;
  /** Estado da busca guardado no rascunho (lido só ao abrir). */
  inicial?: EstadoBusca | null;
  /** Avisa a cada mudança, para a página guardar no rascunho. */
  onEstado?: (estado: EstadoBusca) => void;
};

/** Busca a venda no CV pelo número da reserva e devolve os dados para a tela. */
export function BuscaCV({ onResultado, inicial, onEstado }: Props) {
  const [brutos, setBrutos] = useState<string | null>(inicial?.brutos ?? null);
  const [copiado, setCopiado] = useState(false);
  const [idreserva, setIdreserva] = useState(inicial?.idreserva ?? "");
  const [buscando, setBuscando] = useState(false);
  const [etapa, setEtapa] = useState<Etapa>("reserva");
  const [segundos, setSegundos] = useState(0);

  // Contador de tempo enquanto busca: o CV limita as consultas e a espera pode passar de alguns segundos.
  useEffect(() => {
    if (!buscando) return;
    setSegundos(0);
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [buscando]);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<ResumoBusca | null>(inicial?.ok ?? null);

  // A página guarda isto no rascunho: ao voltar, a busca aparece como estava.
  useEffect(() => {
    onEstado?.({ modo: "reserva", idreserva, empreendimento: "", bloco: "", unidade: "", ok, brutos });
  }, [onEstado, idreserva, ok, brutos]);

  const pedido: PedidoVenda | null = idreserva.trim() ? { idreserva: idreserva.trim() } : null;

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (!pedido) return setErro("Informe o número da reserva.");
    setErro(null);
    setOk(null);
    setBrutos(null);
    setCopiado(false);
    setBuscando(true);
    try {
      const r = await buscarVenda(pedido, undefined, setEtapa);
      if (!r.achou) return setErro(r.mensagem);
      setOk({
        idreserva: r.venda.idreserva,
        avisos: r.avisos,
        faltando: r.venda.faltando.length,
        series: r.venda.series ?? [],
        regras: r.brutos?.comissoes.length ?? 0,
        pessoas: r.pessoas?.length ?? 0,
      });
      if (r.brutos) setBrutos(JSON.stringify(mascararDados(r.brutos), null, 2));
      onResultado(r);
    } catch (e) {
      setErro(e instanceof ErroCV ? e.message : "Não foi possível consultar o CV. Tente de novo.");
    } finally {
      setBuscando(false);
    }
  }

  return (
    <section aria-label="Buscar no CV" className="flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-navy">
          <Search className="h-4 w-4" aria-hidden="true" /> Buscar no CV
        </h3>
      </div>

      <form onSubmit={buscar} className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-[200px] flex-1 flex-col gap-1.5">
          <Label htmlFor="cv-reserva">Reserva (nº)</Label>
          <Input id="cv-reserva" className="h-11" inputMode="numeric" value={idreserva} onChange={(e) => setIdreserva(e.target.value)} placeholder="Número da reserva no CV" />
        </div>
        <Button type="submit" className="h-11" disabled={buscando}>
          {buscando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="mr-2 h-4 w-4" aria-hidden="true" />}
          {buscando ? "Buscando no CV…" : "Buscar no CV"}
        </Button>
      </form>

      {buscando && (
        <p role="status" className="text-xs text-muted-foreground">
          {etapa === "reserva" ? "Procurando a reserva no CV" : etapa === "unidade" ? "Lendo o preço da unidade" : "Lendo as condições de pagamento"}… {segundos}s
          {segundos >= 15 ? " (o CV limita o número de consultas por minuto, aguarde)" : ""}
        </p>
      )}

      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}

      {ok && (
        <div role="status" className="flex flex-col gap-1 text-sm text-emerald-800">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Reserva {ok.idreserva} carregada do CV. Confira os dados abaixo.
          </p>
          {ok.avisos.map((a) => (
            <p key={a} className="text-amber-800">
              {a}
            </p>
          ))}
          {ok.faltando > 0 && <p className="text-amber-800">Alguns campos não vieram do CV e estão destacados para preencher.</p>}
          <p className="text-muted-foreground">
            No CV: {ok.regras} {ok.regras === 1 ? "regra de comissão" : "regras de comissão"}, {ok.pessoas}{" "}
            {ok.pessoas === 1 ? "pessoa da Domma identificada" : "pessoas da Domma identificadas"} para os beneficiários.
          </p>
          {brutos && (
            <details className="text-muted-foreground">
              <summary className="cursor-pointer">Dados brutos do CV (sem dados pessoais)</summary>
              <p className="mt-1 text-xs">
                Nomes, documentos e dados bancários aparecem como «texto N». Serve para conferir quais campos o CV devolve; pode ser copiado e enviado ao suporte.
              </p>
              <button
                type="button"
                className="my-2 rounded border px-3 py-1 text-xs"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(brutos);
                    setCopiado(true);
                  } catch {
                    setCopiado(false);
                  }
                }}
              >
                {copiado ? "Copiado" : "Copiar"}
              </button>
              <pre aria-label="Dados brutos do CV" className="max-h-72 overflow-auto rounded bg-card p-3 text-[11px] leading-snug">
                {brutos}
              </pre>
            </details>
          )}
          {ok.series.length > 0 && (
            <details className="text-muted-foreground">
              <summary className="cursor-pointer">Séries de pagamento no CV ({ok.series.length})</summary>
              <ul className="mt-1 list-disc pl-5">
                {ok.series.map((s, i) => (
                  <li key={`${s.nome}-${i}`}>
                    {s.nome}: {formatarBRL(s.valorCentavos)}
                    {s.parcelas > 1 ? ` × ${s.parcelas}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
