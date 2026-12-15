import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CabecalhoPagina } from "@/components/layout/shell/CabecalhoPagina";
import { PageLoader } from "@/components/layout/PageLoader";
import { AvisoModoTeste } from "@/components/comissoes/AvisoModoTeste";
import { EtapasAprovacao } from "@/components/comissoes/EtapasAprovacao";
import { DialogoMotivo } from "@/components/comissoes/os/DialogoMotivo";
import AcessoNegado from "@/pages/comissoes/AcessoNegado";
import { rotuloDoNivel, type Aprovadores, type ItemAprovacao } from "@/lib/comissoes/aprovacao/aprovacao";
import { CHAVE_CONSULTA_APROVACOES, decidirAprovacao, listarAprovacoes, salvarAprovadores } from "@/lib/comissoes/aprovacao/cliente";
import { comissoesDisponivel } from "@/lib/comissoes/banco";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { cn } from "@/lib/utils";

type Filtro = "minhas" | "andamento" | "aprovadas" | "reprovadas";

const FILTROS: { id: Filtro; rotulo: string; casa: (i: ItemAprovacao) => boolean }[] = [
  { id: "minhas", rotulo: "Para eu aprovar", casa: (i) => i.possoDecidir },
  { id: "andamento", rotulo: "Aguardando", casa: (i) => i.estado.situacao === "aguardando" },
  { id: "aprovadas", rotulo: "Aprovadas", casa: (i) => i.estado.situacao === "aprovada" },
  { id: "reprovadas", rotulo: "Reprovadas", casa: (i) => i.estado.situacao === "reprovada" },
];

/** Alçadas de aprovação da comissão: cada pessoa vê o que está esperando por ela e aprova ou reprova. */
export default function AprovarComissoes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: CHAVE_CONSULTA_APROVACOES, queryFn: listarAprovacoes, enabled: comissoesDisponivel });
  const [filtro, setFiltro] = useState<Filtro>("minhas");
  const [reprovando, setReprovando] = useState<ItemAprovacao | null>(null);
  const [confirmandoTodas, setConfirmandoTodas] = useState(false);

  const decidir = useMutation({
    mutationFn: async (d: { itens: ItemAprovacao[]; decisao: "aprovada" | "reprovada"; motivo?: string }) => {
      for (const i of d.itens) await decidirAprovacao(i.osId, d.decisao, d.motivo);
      return d;
    },
    onSuccess: (d) => {
      const quantas = d.itens.length === 1 ? d.itens[0].numero : `${d.itens.length} vendas`;
      toast.success(`${quantas}: ${d.decisao === "aprovada" ? "aprovação registrada" : "reprovação registrada"}.`);
      setReprovando(null);
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
    onSettled: () => {
      setConfirmandoTodas(false);
      void qc.invalidateQueries({ queryKey: CHAVE_CONSULTA_APROVACOES });
    },
  });

  if (!comissoesDisponivel) return <AcessoNegado titulo="Módulo em teste" motivo="A aprovação de comissões ainda roda só no ambiente local de teste." />;
  if (q.isLoading) return <PageLoader />;

  const itens = q.data?.itens ?? [];
  const ativo = FILTROS.find((f) => f.id === filtro)!;
  const lista = itens.filter(ativo.casa);
  const minhas = itens.filter((i) => i.possoDecidir);

  return (
    <div className="space-y-6 animate-fade-in">
      <CabecalhoPagina
        sobretitulo="Comissões"
        titulo="Aprovar comissões"
        descricao="Cada venda passa por três aprovações antes de entrar no título a pagar."
      />
      <AvisoModoTeste />
      {q.isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar as aprovações: {mensagemDeErro(q.error)}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {FILTROS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filtro === f.id}
            onClick={() => setFiltro(f.id)}
            className={cn("h-10 rounded-full border px-4 text-sm font-bold", filtro === f.id ? "border-navy bg-navy text-white" : "border-[#cfdcf0] bg-white text-navy hover:border-primary")}
          >
            {f.rotulo} ({itens.filter(f.casa).length})
          </button>
        ))}
        {filtro === "minhas" && minhas.length > 1 && (
          <div className="ml-auto flex gap-2">
            {confirmandoTodas && (
              <Button type="button" variant="outline" className="h-10" disabled={decidir.isPending} onClick={() => setConfirmandoTodas(false)}>
                Voltar
              </Button>
            )}
            <Button
              type="button"
              className="h-10 font-bold"
              disabled={decidir.isPending}
              onClick={() => (confirmandoTodas ? decidir.mutate({ itens: minhas, decisao: "aprovada" }) : setConfirmandoTodas(true))}
            >
              {confirmandoTodas ? `Confirmar ${minhas.length} aprovações` : `Aprovar todas (${minhas.length})`}
            </Button>
          </div>
        )}
      </div>

      {lista.length === 0 ? (
        <p className="rounded-2xl border border-[#cfdcf0] bg-white p-6 text-center text-sm text-muted-foreground">
          {filtro === "minhas" ? "Nada esperando a sua aprovação." : "Nenhuma venda aqui."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {lista.map((i) => (
            <li key={i.osId} className="flex flex-col gap-3 rounded-[18px] border border-[#cfdcf0] bg-white p-5">
              <div className="flex flex-wrap items-start gap-3">
                <div className="mr-auto min-w-0">
                  <div className="font-extrabold text-navy">{i.cliente || i.numero}</div>
                  <div className="text-xs text-muted-foreground">
                    {i.numero} · {[i.empreendimento, i.unidade].filter(Boolean).join(" · ")}
                    {i.corretor ? ` · ${i.corretor}` : ""}
                  </div>
                </div>
                <div className="font-display text-xl font-extrabold text-navy">{formatarBRL(i.totalCentavos)}</div>
              </div>
              <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                {i.beneficiarios.map((b, n) => (
                  <li key={n}>
                    <span className="font-semibold">{b.nome || "—"}</span> <span className="text-muted-foreground">({b.rotulo})</span> {formatarBRL(b.valorCentavos)}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-3 border-t border-[#eef2f8] pt-3">
                <div className="mr-auto flex flex-col gap-1">
                  <EtapasAprovacao decisoes={i.decisoes} estado={i.estado} />
                  <span className="text-xs text-muted-foreground">
                    {i.estado.situacao === "aguardando" && `Agora: ${rotuloDoNivel(i.estado.nivel)}${i.estado.nivel === 1 && i.gerente ? ` (${i.gerente})` : ""}`}
                    {i.estado.situacao === "aprovada" && "Aprovada nas três etapas."}
                    {i.estado.situacao === "reprovada" && `Reprovada por ${i.estado.nome}: ${i.estado.motivo}`}
                  </span>
                </div>
                {i.possoDecidir && (
                  <>
                    <Button type="button" variant="outline" className="h-10 gap-1.5 text-destructive hover:text-destructive" aria-label={`Reprovar a ${i.numero}`} disabled={decidir.isPending} onClick={() => setReprovando(i)}>
                      <X className="h-4 w-4" aria-hidden="true" /> Reprovar
                    </Button>
                    <Button type="button" className="h-10 gap-1.5 bg-[#f5a40b] font-extrabold text-navy hover:bg-[#e69800]" aria-label={`Aprovar a ${i.numero}`} disabled={decidir.isPending} onClick={() => decidir.mutate({ itens: [i], decisao: "aprovada" })}>
                      <Check className="h-4 w-4" aria-hidden="true" /> Aprovar
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {q.data?.podeConfigurar && <QuemAprova atual={q.data.aprovadores} emTeste={q.data.emTeste} />}

      <DialogoMotivo
        aberto={reprovando !== null}
        titulo={`Reprovar ${reprovando?.numero ?? ""}`}
        descricao="A venda não entra no título a pagar. Para corrigir, cancele a OS e gere outra."
        rotulo="Motivo da reprovação"
        exemplo="Ex.: percentual do corretor errado"
        botao="Reprovar"
        ocupado={decidir.isPending}
        onFechar={() => setReprovando(null)}
        onConfirmar={(motivo) => reprovando && decidir.mutate({ itens: [reprovando], decisao: "reprovada", motivo })}
      />
    </div>
  );
}

/** Quem aprova cada etapa (só o administrador vê). O gerente sai da própria venda. */
function QuemAprova({ atual, emTeste }: { atual: Aprovadores; emTeste: boolean }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Aprovadores>(atual);
  useEffect(() => setForm(atual), [atual.backoffice, atual.admin]); // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = useMutation({
    mutationFn: () => salvarAprovadores(form),
    onSuccess: () => {
      toast.success("Aprovadores salvos.");
      void qc.invalidateQueries({ queryKey: CHAVE_CONSULTA_APROVACOES });
    },
    onError: (e) => toast.error(`Não foi possível salvar: ${mensagemDeErro(e)}`),
  });
  return (
    <form
      aria-label="Quem aprova"
      className="flex flex-col gap-4 rounded-[18px] border border-[#cfdcf0] bg-white p-5"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate();
      }}
    >
      <div>
        <h2 className="text-lg font-bold text-navy">Quem aprova</h2>
        <p className="text-sm text-muted-foreground">
          1ª etapa: o gerente de cada venda. {emTeste ? "No modo de teste, o administrador pode aprovar as três etapas." : "Informe o e-mail de acesso de quem aprova as outras duas."}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="aprovador-backoffice">2ª etapa: líder do backoffice (e-mail)</Label>
          <Input id="aprovador-backoffice" type="email" value={form.backoffice} onChange={(e) => setForm({ ...form, backoffice: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="aprovador-admin">3ª etapa: Gabriel (e-mail)</Label>
          <Input id="aprovador-admin" type="email" value={form.admin} onChange={(e) => setForm({ ...form, admin: e.target.value })} />
        </div>
      </div>
      <Button type="submit" className="h-10 self-end" disabled={salvar.isPending}>
        {salvar.isPending ? "Salvando…" : "Salvar"}
      </Button>
    </form>
  );
}
