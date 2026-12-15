import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { cn } from "@/lib/utils";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { ultimaSincronizacao, type NomeSync, type ResultadoSync } from "@/lib/comissoes/sienge/sincronizar";

type Props = {
  rotulo: string;
  /** Identifica a sincronização (para guardar e mostrar a última vez). */
  chave: NomeSync;
  executar: () => Promise<ResultadoSync>;
  /** Consultas da tela a recarregar depois de sincronizar. */
  invalidar?: string[][];
  /** Quem informa os dados: aparece na ajuda do botão. */
  origem: "Sienge" | "CV";
};

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Botão padrão de "Sincronizar": só leitura na API (Sienge ou CV), com a última vez e o resultado. Só administradores executam. */
export function BotaoSincronizar({ rotulo, chave, executar, invalidar = [], origem }: Props) {
  const { configurar: admin } = useAcessoComissoes();
  const qc = useQueryClient();
  const ultimaQ = useQuery({ queryKey: ["sync-ultima", chave], queryFn: () => ultimaSincronizacao(chave) });

  const sincronizar = useMutation({
    mutationFn: executar,
    onSuccess: (r) => {
      toast.success(`Sincronizado com o ${origem}: ${r.resumo}`);
      qc.invalidateQueries({ queryKey: ["sync-ultima", chave] });
      for (const k of invalidar) qc.invalidateQueries({ queryKey: k });
    },
    onError: (e) => toast.error(mensagemDeErro(e)),
  });

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex items-center gap-3">
        <span className="text-xs text-muted-foreground">{ultimaQ.data ? `Última sincronização: ${quando(ultimaQ.data)}` : "Ainda não sincronizado"}</span>
        {admin && (
          <Button type="button" variant="outline" className="h-10" disabled={sincronizar.isPending} onClick={() => sincronizar.mutate()} title={`Lê os dados do ${origem}. Nada é criado nem alterado lá.`}>
            <RefreshCw className={cn("mr-1 h-4 w-4", sincronizar.isPending && "animate-spin")} aria-hidden="true" />
            {sincronizar.isPending ? "Sincronizando…" : rotulo}
          </Button>
        )}
      </div>
      {sincronizar.isError && (
        <p role="alert" className="max-w-[56ch] text-sm text-destructive sm:text-right">
          {mensagemDeErro(sincronizar.error)}
        </p>
      )}
      {sincronizar.isSuccess && (
        <div role="status" className="max-w-[56ch] text-sm text-emerald-800 sm:text-right">
          <p>{sincronizar.data.resumo}</p>
          {sincronizar.data.avisos.map((a) => (
            <p key={a} className="text-amber-800">
              {a}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
