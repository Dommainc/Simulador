import { cn } from "@/lib/utils";
import type { Origem } from "@/lib/comissoes/os/tipos";

const ESTILO: Partial<Record<Origem, { rotulo: string; classe: string }>> = {
  cv: { rotulo: "CV", classe: "bg-sky-100 text-sky-900" },
  // Dado que a pessoa já cadastrou numa OS anterior e que o sistema preencheu sozinho.
  editado: { rotulo: "Salvo", classe: "bg-emerald-100 text-emerald-900" },
  calculado: { rotulo: "Calculado", classe: "bg-cyan-100 text-cyan-900" },
  config: { rotulo: "Config.", classe: "bg-amber-100 text-amber-900" },
};

/** Etiqueta da origem de um campo. Campos digitados à mão ("manual") não levam etiqueta. */
export function EtiquetaOrigem({ origem, className }: { origem: Origem; className?: string }) {
  const e = ESTILO[origem];
  if (!e) return null;
  return <span className={cn("rounded-full px-2 py-px text-[11px] font-medium", e.classe, className)}>{e.rotulo}</span>;
}
