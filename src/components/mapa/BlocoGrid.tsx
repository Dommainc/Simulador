import { MapaBloco, MapaUnidade, UnidadeStatus } from '@/types/mapa';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';

interface Props {
  bloco: MapaBloco;
  valores: ValoresMap;
  onSelect: (u: MapaUnidade) => void;
  hideBloqueada?: boolean;
}

/** Cores das unidades no redesign: cor de fundo, borda e texto, com a bolinha de legenda. */
const ESTILO: Record<UnidadeStatus, { classe: string; ponto: string }> = {
  disponivel: { classe: 'border-emerald-600 bg-emerald-500 text-white hover:bg-emerald-600', ponto: 'bg-white' },
  reservada: { classe: 'border-amber-500 bg-amber-400 text-black hover:bg-amber-500', ponto: 'bg-black' },
  vendida: { classe: 'border-rose-600 bg-rose-500 text-white hover:bg-rose-600', ponto: 'bg-white' },
  bloqueada: { classe: 'border-gray-500 bg-gray-400 text-white hover:bg-gray-500', ponto: 'bg-white' },
  em_processo: { classe: 'border-blue-600 bg-blue-500 text-white hover:bg-blue-600', ponto: 'bg-white' },
  desconhecido: { classe: 'border-zinc-400 bg-zinc-300 text-black hover:bg-zinc-400', ponto: 'bg-black' },
};

export function BlocoGrid({ bloco, valores, onSelect, hideBloqueada = false }: Props) {
  const totals = bloco.unidades.reduce(
    (acc, u) => { acc[u.status] = (acc[u.status] ?? 0) + 1; acc.total++; return acc; },
    { total: 0 } as Record<string, number>
  );

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[#d6e3f5] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[15px] font-bold text-[#14223d]">
          {bloco.fase} · {bloco.bloco}
        </span>
        <span className="flex-none rounded-full bg-[#e3f6ec] px-2.5 py-[3px] text-[12px] font-semibold text-[#0f6b43]">
          {totals.disponivel ?? 0} disponíveis
        </span>
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-[#5a6f92]">
        <span>Total <b className="text-[#14223d]">{totals.total}</b></span>
        <span>Reservadas <b className="text-[#14223d]">{totals.reservada ?? 0}</b></span>
        <span>Vendidas <b className="text-[#14223d]">{totals.vendida ?? 0}</b></span>
        {!hideBloqueada && <span>Bloqueadas <b className="text-[#14223d]">{totals.bloqueada ?? 0}</b></span>}
      </div>

      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-5">
        {bloco.unidades.map((u, i) => {
          const v = valores[`${u.bloco}::${u.unidade}`];
          const tooltip = [
            v?.valor_venda != null ? `Venda: R$ ${v.valor_venda.toLocaleString('pt-BR')}` : null,
            v?.valor_avaliacao != null ? `Avaliação: R$ ${v.valor_avaliacao.toLocaleString('pt-BR')}` : null,
          ].filter(Boolean).join(' | ');
          const estilo = ESTILO[u.status] ?? ESTILO.desconhecido;
          return (
            <button
              key={`${u.bloco}-${u.unidade}-${i}`}
              type="button"
              onClick={() => onSelect(u)}
              title={tooltip || undefined}
              className={`flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] border transition-all duration-150 hover:-translate-y-px ${estilo.classe}`}
            >
              <span className="text-[13px] font-bold leading-none">{u.unidade}</span>
              <span className="flex items-center gap-1 text-[10px] font-semibold leading-none">
                <span className={`h-1.5 w-1.5 rounded-full ${estilo.ponto}`} />
                {u.area_total != null ? `${u.area_total} m²` : u.bloco}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
