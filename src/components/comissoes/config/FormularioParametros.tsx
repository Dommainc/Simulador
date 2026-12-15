import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { centavosDe, centavosParaCampo, mascaraDinheiro } from "@/lib/comissoes/os/formulario";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { PARAMETROS, validarParametro, type DefParametro, type GrupoParametros } from "@/lib/comissoes/config/definicoes";
import { lerParametros, salvarParametros } from "@/lib/comissoes/config/repositorio";

export const CLASSE_SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60";

type Props = { grupo: GrupoParametros; titulo: string; descricao?: string };

/** Formulário de um grupo de parâmetros (CV, Sienge ou valores fixos). Só administradores editam. */
export function FormularioParametros({ grupo, titulo, descricao }: Props) {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["parametros", grupo], queryFn: () => lerParametros(grupo) });
  const [edicao, setEdicao] = useState<Record<string, string>>({});

  const defs = PARAMETROS[grupo];
  const valor = (d: DefParametro) => edicao[d.chave] ?? q.data?.[d.chave] ?? d.padrao;
  const erro = (d: DefParametro) => validarParametro(d, valor(d));
  const temErro = defs.some((d) => erro(d));

  const salvar = useMutation({
    mutationFn: () => salvarParametros(edicao),
    onSuccess: () => {
      toast.success("Configurações salvas.");
      setEdicao({});
      qc.invalidateQueries({ queryKey: ["parametros"] });
      qc.invalidateQueries({ queryKey: ["envio-cv"] });
      qc.invalidateQueries({ queryKey: ["fixos"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  function campo(d: DefParametro) {
    const id = `param-${d.chave}`;
    const v = valor(d);
    if (d.tipo === "sim_nao" || d.tipo === "opcoes") {
      return (
        <select id={id} className={CLASSE_SELECT} value={v} disabled={!admin} onChange={(e) => setEdicao({ ...edicao, [d.chave]: e.target.value })}>
          {(d.opcoes ?? []).map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      );
    }
    if (d.tipo === "dinheiro") {
      return (
        <div className="relative">
          <span aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
            R$
          </span>
          <Input
            id={id}
            className="pl-9"
            inputMode="numeric"
            autoComplete="off"
            readOnly={!admin}
            value={centavosParaCampo(Number(v) || 0)}
            onChange={(e) => setEdicao({ ...edicao, [d.chave]: String(centavosDe(mascaraDinheiro(e.target.value))) })}
          />
        </div>
      );
    }
    return <Input id={id} value={v} readOnly={!admin} inputMode={d.tipo === "numero" ? "numeric" : undefined} aria-invalid={erro(d) ? true : undefined} onChange={(e) => setEdicao({ ...edicao, [d.chave]: e.target.value })} />;
  }

  return (
    <section className="flex flex-col gap-4 painel p-5" aria-label={titulo}>
      <div>
        <h2 className="text-lg font-semibold">{titulo}</h2>
        {descricao && <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">{descricao}</p>}
      </div>
      {q.isError && (
        <p role="alert" className="text-sm text-destructive">
          Não consegui carregar as configurações: {mensagemDeErro(q.error)} Estão valendo os padrões.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {defs.map((d) => (
          <div key={d.chave} className="flex flex-col gap-1.5">
            <Label htmlFor={`param-${d.chave}`}>{d.rotulo}</Label>
            {campo(d)}
            {erro(d) ? <p className="text-sm text-destructive">{erro(d)}</p> : <p className="text-sm text-muted-foreground">{d.ajuda}</p>}
          </div>
        ))}
      </div>
      {admin && (
        <Button type="button" className="self-start" disabled={salvar.isPending || temErro || Object.keys(edicao).length === 0} onClick={() => salvar.mutate()}>
          {salvar.isPending ? "Salvando…" : "Salvar configurações"}
        </Button>
      )}
    </section>
  );
}
