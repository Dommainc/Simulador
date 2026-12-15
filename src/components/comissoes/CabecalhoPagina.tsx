import type { ReactNode } from "react";
import { CabecalhoPagina as CabecalhoSimulador } from "@/components/layout/shell/CabecalhoPagina";

type Props = {
  eyebrow?: string;
  titulo: string;
  descricao?: string;
  /** Dentro de uma aba da Gestão de comissões: título menor (h2), sem a linha de apoio. */
  embutida?: boolean;
  children?: ReactNode;
};

/** Cabeçalho das telas de comissões com o visual do simulador (as telas portadas do Domma Pay usam estas props). */
export function CabecalhoPagina({ eyebrow, titulo, descricao, embutida = false, children }: Props) {
  if (!embutida) return <CabecalhoSimulador sobretitulo={eyebrow ?? "Comissões"} titulo={titulo} descricao={descricao} acoes={children} />;
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-xl font-bold leading-tight tracking-[-0.01em] text-[#14223d]">{titulo}</h2>
        {descricao && <p className="mt-1 max-w-[68ch] text-sm text-[#44587c]">{descricao}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
