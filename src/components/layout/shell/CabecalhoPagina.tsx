import type { ReactNode } from 'react';

interface Props {
  /** Linha pequena acima do título (ex.: a data de hoje ou a seção da página). */
  sobretitulo: string;
  titulo: string;
  descricao?: ReactNode;
  /** Botões à direita, alinhados à base do título. */
  acoes?: ReactNode;
  className?: string;
}

/** Cabeçalho de página do redesign: linha de apoio, título grande e descrição. */
export function CabecalhoPagina({ sobretitulo, titulo, descricao, acoes, className = '' }: Props) {
  return (
    <div className={`flex flex-wrap items-end gap-5 ${className}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[13px] font-semibold capitalize text-[#2c5fb3]">
          <span className="h-1.5 w-5 rounded-full bg-gradient-to-r from-[#2c5fb3] to-[#f59e0b]" />
          {sobretitulo}
        </div>
        <h1 className="mt-1 text-[28px] font-bold leading-[1.15] tracking-[-0.02em] text-[#14223d]">{titulo}</h1>
        {descricao && <div className="mt-1.5 text-[15px] text-[#44587c]">{descricao}</div>}
      </div>
      {acoes && <div className="flex flex-none items-center gap-2.5">{acoes}</div>}
    </div>
  );
}
