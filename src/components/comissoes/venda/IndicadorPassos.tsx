import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type NumeroPasso = 1 | 2 | 3 | 4;

type Props = {
  passo: NumeroPasso;
  /** Até qual passo dá para ir agora (os seguintes ficam travados). */
  liberadoAte: NumeroPasso;
  onIr: (passo: NumeroPasso) => void;
};

export const PASSOS: { n: NumeroPasso; titulo: string }[] = [
  { n: 1, titulo: "Simulação" },
  { n: 2, titulo: "Regra e cálculo" },
  { n: 3, titulo: "Gerar OS" },
  { n: 4, titulo: "Envio ao Sienge" },
];

/** Indicador dos quatro passos da nova comissão; o passo atual leva `aria-current="step"`. */
export function IndicadorPassos({ passo, liberadoAte, onIr }: Props) {
  return (
    <nav aria-label="Passos da comissão">
      <ol className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {PASSOS.map(({ n, titulo }) => {
          const atual = passo === n;
          const concluido = n < passo;
          const bloqueado = n > liberadoAte;
          return (
            <li key={n}>
              <button
                type="button"
                aria-label={`Passo ${n}: ${titulo}`}
                aria-current={atual ? "step" : undefined}
                disabled={bloqueado}
                onClick={() => onIr(n)}
                className={cn(
                  "flex min-h-12 w-full items-center gap-2.5 rounded-[14px] px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                  atual ? "bg-primary text-white" : concluido ? "bg-[#dbe9fc] text-[#1f4a8f]" : "border border-[#cfdcf0] bg-white text-[#4a5b78]",
                )}
              >
                <span aria-hidden="true" className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-extrabold", atual ? "bg-white text-primary" : concluido ? "bg-primary text-white" : "bg-[#eef4fc] text-[#4a5b78]")}>
                  {concluido ? <Check className="h-3.5 w-3.5" /> : n}
                </span>
                {titulo}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
