import { MapaBloco, MapaUnidade, STATUS_COLOR } from '@/types/mapa';
import type { ValoresMap } from '@/hooks/useMapaDisponibilidade';

interface Props {
  bloco: MapaBloco;
  valores: ValoresMap;
  onSelect: (u: MapaUnidade) => void;
  hideBloqueada?: boolean;
}

export function BlocoGrid({ bloco, valores, onSelect, hideBloqueada = false }: Props) {
  const totals = bloco.unidades.reduce(
    (acc, u) => { acc[u.status] = (acc[u.status] ?? 0) + 1; acc.total++; return acc; },
    { total: 0 } as Record<string, number>
  );

  return (
    <div className="border rounded-lg bg-card">
      <div className="p-3 border-b">
        <div className="font-semibold">{bloco.fase} » {bloco.bloco}</div>
        <div className="text-xs text-muted-foreground mt-1">
          Total: <b>{totals.total}</b> ·
          {' '}<span className="text-emerald-600">Disp. {totals.disponivel ?? 0}</span> ·
          {' '}<span className="text-amber-600">Res. {totals.reservada ?? 0}</span> ·
          {' '}<span className="text-rose-600">Vend. {totals.vendida ?? 0}</span>
          {!hideBloqueada && (
            <>{' '}· <span className="text-gray-600">Bloq. {totals.bloqueada ?? 0}</span></>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-1 p-2">
        {bloco.unidades.map((u, i) => {
          const v = valores[`${u.bloco}::${u.unidade}`];
          const tooltip = [
            v?.valor_venda != null ? `Venda: R$ ${v.valor_venda.toLocaleString('pt-BR')}` : null,
            v?.valor_avaliacao != null ? `Avaliação: R$ ${v.valor_avaliacao.toLocaleString('pt-BR')}` : null,
          ].filter(Boolean).join(' | ');
          return (
            <button
              key={`${u.bloco}-${u.unidade}-${i}`}
              onClick={() => onSelect(u)}
              className={`text-xs rounded px-2 py-2 text-center transition-colors ${STATUS_COLOR[u.status]}`}
              title={tooltip || undefined}
            >
              <div className="font-medium leading-tight">{u.bloco} – {u.unidade}</div>
              {u.area_total != null && (
                <div className="opacity-90 text-[10px]">{u.area_total} m²</div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
