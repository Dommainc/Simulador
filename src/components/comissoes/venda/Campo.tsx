import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EtiquetaOrigem } from "@/components/comissoes/os/EtiquetaOrigem";
import { mascaraDinheiro } from "@/lib/comissoes/os/formulario";
import type { Origem } from "@/lib/comissoes/os/tipos";
import { cn } from "@/lib/utils";

type CampoProps = {
  id: string;
  rotulo: string;
  valor: string;
  onChange: (v: string) => void;
  pendente?: boolean;
  tipo?: string;
  dinheiro?: boolean;
  className?: string;
  /** Etiqueta de origem ao lado do rótulo (campos vindos do CV ou calculados). */
  origem?: Origem;
  /** Campo calculado pelo sistema: aparece, mas não se digita nele. */
  somenteLeitura?: boolean;
  /** Preenchido pela busca: travado, com cadeado. */
  travado?: boolean;
};

export function Campo({ id, rotulo, valor, onChange, pendente, tipo = "text", dinheiro, className, origem, somenteLeitura, travado }: CampoProps) {
  const fixo = somenteLeitura || travado;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className={cn("flex items-center gap-2", pendente && "text-amber-800")}>
        {travado && <Lock className="h-3 w-3 text-muted-foreground" aria-label="Preenchido pela busca: travado" />}
        {rotulo}
        {origem && <EtiquetaOrigem origem={origem} />}
      </Label>
      <Input
        id={id}
        type={tipo}
        value={valor}
        inputMode={dinheiro ? "numeric" : undefined}
        placeholder={dinheiro ? "0,00" : undefined}
        aria-invalid={pendente || undefined}
        readOnly={fixo}
        className={cn("h-11", pendente && "border-amber-500 bg-amber-50", fixo && "bg-secondary font-semibold", travado && "cursor-not-allowed text-[#4a5b78]")}
        onChange={(e) => !fixo && onChange(dinheiro ? mascaraDinheiro(e.target.value) : e.target.value)}
      />
    </div>
  );
}

export function Cartao({ titulo, children, acao }: { titulo: string; children: ReactNode; acao?: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 painel p-5" aria-label={titulo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{titulo}</h2>
        {acao}
      </div>
      {children}
    </section>
  );
}
