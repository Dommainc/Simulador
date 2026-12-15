import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CabecalhoPagina } from "@/components/comissoes/CabecalhoPagina";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { EditorRegra } from "@/components/comissoes/regras/EditorRegra";
import { DadosFixos } from "@/components/comissoes/regras/DadosFixos";
import { excluirRegra, listarRegras, salvarRegra } from "@/lib/comissoes/regras/repositorio";
import { listarBeneficiarios } from "@/lib/comissoes/beneficiarios/repositorio";
import { mensagemDeErro, resumoTaxas } from "@/lib/comissoes/regras/regras";
import { paraRascunho, rascunhoVazio, type Rascunho } from "@/lib/comissoes/regras/rascunho";
import type { TipoRegra } from "@/lib/comissoes/motor/tipos";

function formatarData(iso: string | null) {
  if (!iso) return "sem fim";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

export default function Regras({ embutida = false }: { embutida?: boolean } = {}) {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<TipoRegra>("comissao");
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erroServidor, setErroServidor] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // O editor fica abaixo da lista: ao abrir uma regra, leva a tela até ele.
  useEffect(() => {
    if (editando) editorRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [editando]);

  const regras = useQuery({ queryKey: ["regras"], queryFn: listarRegras });
  const beneficiarios = useQuery({ queryKey: ["beneficiarios"], queryFn: listarBeneficiarios });
  const doTipo = useMemo(() => (regras.data ?? []).filter((r) => r.tipo === tipo), [regras.data, tipo]);

  const salvar = useMutation({
    mutationFn: salvarRegra,
    onSuccess: () => {
      toast.success("Regra salva.");
      setEditando(null);
      setErroServidor(null);
      qc.invalidateQueries({ queryKey: ["regras"] });
    },
    onError: (e) => setErroServidor(mensagemDeErro(e)),
  });

  const excluir = useMutation({
    mutationFn: excluirRegra,
    onSuccess: () => {
      toast.success("Regra excluída.");
      setEditando(null);
      setErroServidor(null);
      qc.invalidateQueries({ queryKey: ["regras"] });
    },
    onError: (e) => setErroServidor(mensagemDeErro(e)),
  });

  function abrir(r: Rascunho) {
    setErroServidor(null);
    setEditando(r);
  }

  return (
    <div className={cn("flex flex-col gap-6", !embutida && "p-6 md:p-8")}>
      <CabecalhoPagina eyebrow="Configurações" titulo="Regras de cálculo" embutida={embutida}>
        {admin && (
          <Button type="button" className="h-11" onClick={() => abrir(rascunhoVazio(tipo))}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Nova regra
          </Button>
        )}
      </CabecalhoPagina>

      <div className="flex flex-col gap-6">
        <section className="flex min-w-0 flex-col gap-4 painel p-5" aria-label="Lista de regras">
          <div role="group" aria-label="Tipo de regra" className="flex gap-1 self-start rounded-lg bg-secondary p-1">
            {(["comissao", "premio"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={tipo === t}
                onClick={() => {
                  setTipo(t);
                  setEditando(null);
                }}
                className={cn(
                  "min-h-10 rounded-md px-4 text-sm font-medium",
                  tipo === t ? "bg-card text-navy shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t === "comissao" ? "Comissão" : "Prêmio"}
              </button>
            ))}
          </div>

          {regras.isLoading && <p className="text-sm text-muted-foreground">Carregando regras…</p>}
          {regras.isError && <p className="text-sm text-destructive">Não foi possível carregar as regras: {mensagemDeErro(regras.error)}</p>}
          {regras.isSuccess && doTipo.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhuma regra de {tipo === "comissao" ? "comissão" : "prêmio"} cadastrada.</p>
          )}

          {doTipo.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="p-2 font-medium">Regra</th>
                    <th className="p-2 font-medium">Empreendimento</th>
                    <th className="p-2 font-medium">Vigência</th>
                    <th className="p-2 font-medium">Status</th>
                    <th className="p-2 font-medium"><span className="sr-only">Ações</span></th>
                  </tr>
                </thead>
                <tbody>
                  {doTipo.map((r) => {
                    const selecionada = editando?.id === r.id;
                    return (
                      <tr key={r.id} className={cn("border-t", selecionada && "bg-primary/5")}>
                        <td className="p-2 align-top">
                          <span className="block font-medium text-navy">{r.canal.toUpperCase()} · {r.variante ?? r.nome}</span>
                          <span className="block text-xs leading-relaxed text-muted-foreground">{resumoTaxas(r)}</span>
                        </td>
                        <td className="p-2 align-top">{r.empreendimentoChave ?? "Todos"}</td>
                        <td className="p-2 align-top whitespace-nowrap">
                          {formatarData(r.vigenciaInicio)} – {formatarData(r.vigenciaFim)}
                        </td>
                        <td className="p-2 align-top">
                          <span
                            className={cn(
                              "whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs",
                              r.ativa ? "bg-emerald-100 text-emerald-800" : "bg-secondary text-muted-foreground",
                            )}
                          >
                            {r.ativa ? "Ativa" : "Inativa"}
                          </span>
                        </td>
                        <td className="p-2 text-right align-top">
                          <button
                            type="button"
                            onClick={() => abrir(paraRascunho(r))}
                            aria-label={admin ? `Editar ${r.canal.toUpperCase()} · ${r.variante ?? r.nome}` : `Ver ${r.canal.toUpperCase()} · ${r.variante ?? r.nome}`}
                            className="min-h-10 whitespace-nowrap rounded-lg border px-3 text-sm font-medium text-navy hover:bg-secondary"
                          >
                            {admin ? "Editar" : "Ver"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="min-w-0" ref={editorRef}>
          {editando ? (
            <EditorRegra
              inicial={editando}
              somenteLeitura={!admin}
              salvando={salvar.isPending}
              erroServidor={erroServidor}
              beneficiarios={beneficiarios.data ?? []}
              onSalvar={(regra) => salvar.mutate(regra)}
              onExcluir={(id) => {
                if (window.confirm("Excluir esta regra? Isso não pode ser desfeito. Se ela já foi usada em alguma OS, não será possível excluir.")) excluir.mutate(id);
              }}
              excluindo={excluir.isPending}
              onCancelar={() => setEditando(null)}
            />
          ) : (
            <div className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
              Escolha uma regra na lista{admin ? " ou crie uma nova" : ""}.
            </div>
          )}
        </div>
      </div>

      <DadosFixos somenteLeitura={!admin} />
    </div>
  );
}
