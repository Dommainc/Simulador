import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lerConfiguracoes, salvarConfiguracoes, type Configuracoes } from "@/lib/comissoes/regras/repositorio";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";

const CAMPOS: { chave: keyof Configuracoes; rotulo: string; largo?: boolean }[] = [
  { chave: "diretor_vendas", rotulo: "Dir. de vendas" },
  { chave: "diretor_financeiro", rotulo: "Dir. financeiro" },
  { chave: "aviso", rotulo: "Aviso no rodapé", largo: true },
];

export function DadosFixos({ somenteLeitura }: { somenteLeitura: boolean }) {
  const qc = useQueryClient();
  const consulta = useQuery({ queryKey: ["configuracoes"], queryFn: lerConfiguracoes });
  const [valores, setValores] = useState<Configuracoes | null>(null);

  useEffect(() => {
    if (consulta.data) setValores(consulta.data);
  }, [consulta.data]);

  const salvar = useMutation({
    mutationFn: salvarConfiguracoes,
    onSuccess: () => {
      toast.success("Dados fixos salvos.");
      qc.invalidateQueries({ queryKey: ["configuracoes"] });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  return (
    <section className="flex flex-col gap-4 painel p-5" aria-labelledby="dados-fixos">
      <h2 id="dados-fixos" className="text-base font-semibold">
        Dados fixos da OS
      </h2>
      {consulta.isError && <p className="text-sm text-destructive">Não foi possível carregar: {mensagemDeErro(consulta.error)}</p>}
      {valores && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            salvar.mutate(valores);
          }}
        >
          <fieldset disabled={somenteLeitura || salvar.isPending} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CAMPOS.map((c) => (
              <div key={c.chave} className={`flex flex-col gap-1.5 ${c.largo ? "sm:col-span-2 lg:col-span-4" : ""}`}>
                <Label htmlFor={`cfg-${c.chave}`}>{c.rotulo}</Label>
                <Input id={`cfg-${c.chave}`} value={valores[c.chave]} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} />
              </div>
            ))}
          </fieldset>
          {!somenteLeitura && (
            <Button type="submit" className="self-end" disabled={salvar.isPending}>
              {salvar.isPending ? "Salvando…" : "Salvar dados fixos"}
            </Button>
          )}
        </form>
      )}
    </section>
  );
}
