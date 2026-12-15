import { Check, X } from "lucide-react";
import { NIVEIS, type Decisao, type Estado } from "@/lib/comissoes/aprovacao/aprovacao";
import { cn } from "@/lib/utils";

/** As três etapas da aprovação, mostrando quem já aprovou, onde está e onde foi reprovada. */
export function EtapasAprovacao({ decisoes, estado }: { decisoes: Decisao[]; estado: Estado }) {
  return (
    <ol aria-label="Etapas da aprovação" className="flex flex-wrap gap-1.5">
      {NIVEIS.map((n) => {
        const d = decisoes.find((x) => x.nivel === n.nivel);
        const daVez = estado.situacao === "aguardando" && estado.nivel === n.nivel;
        return (
          <li
            key={n.nivel}
            title={d ? `${n.rotulo}: ${d.decisao} por ${d.nome} em ${new Date(d.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : n.rotulo}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold",
              d?.decisao === "aprovada" && "bg-emerald-100 text-emerald-800",
              d?.decisao === "reprovada" && "bg-red-100 text-red-800",
              !d && daVez && "bg-[#fff7e6] text-[#8a5a00] ring-1 ring-[#f5a40b]",
              !d && !daVez && "bg-secondary text-muted-foreground",
            )}
          >
            {d?.decisao === "aprovada" && <Check className="h-3 w-3" aria-hidden="true" />}
            {d?.decisao === "reprovada" && <X className="h-3 w-3" aria-hidden="true" />}
            {n.nivel}. {n.curto}
            <span className="sr-only">{d ? ` ${d.decisao}` : daVez ? " aguardando" : " ainda não"}</span>
          </li>
        );
      })}
    </ol>
  );
}
