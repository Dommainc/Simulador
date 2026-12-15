import { Building2, Check } from 'lucide-react';
import { fotoDoEmpreendimento } from '@/lib/fotosEmpreendimento';

interface Props {
  nome: string;
  cidade?: string | null;
  ativo: boolean;
  onClick: () => void;
}

/** Cartão de escolha do empreendimento no mapa: foto em cima, nome e cidade embaixo. */
export function CartaoEmpreendimento({ nome, cidade, ativo, onClick }: Props) {
  const foto = fotoDoEmpreendimento(nome);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-white text-left transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3b7ae0] focus-visible:ring-offset-2 ${
        ativo
          ? 'border-[#1d3658] ring-2 ring-[#1d3658] shadow-[0_18px_34px_-20px_rgba(29,54,88,.7)]'
          : 'border-[#d6e3f5] hover:-translate-y-0.5 hover:border-[#b9cfee] hover:shadow-[0_16px_30px_-22px_rgba(29,54,88,.65)]'
      }`}
    >
      <span className="relative block aspect-[3/2] w-full overflow-hidden bg-[#e9f1fc]">
        {foto ? (
          <img
            src={foto}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <span className="grid h-full w-full place-items-center bg-gradient-to-br from-[#e9f1fc] to-[#cfdff6] text-[#5a6f92]">
            <Building2 className="h-10 w-10" strokeWidth={1.5} />
          </span>
        )}
        {ativo && (
          <span className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-[#1d3658] text-white shadow-md">
            <Check className="h-4 w-4" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={`flex min-w-0 flex-col px-4 py-3 ${ativo ? 'bg-[#1d3658]' : ''}`}>
        <span className={`truncate text-[15px] font-bold ${ativo ? 'text-white' : 'text-[#14223d]'}`}>{nome}</span>
        <span className={`truncate text-[12.5px] ${ativo ? 'text-[#c3d4ef]' : 'text-[#5a6f92]'}`}>{cidade || ' '}</span>
      </span>
    </button>
  );
}
