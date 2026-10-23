import { ChevronDown, FilterX, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { STATUS_LABEL, type UnidadeStatus } from '@/types/mapa';
import { contarFiltrosMapa, FILTROS_MAPA_VAZIOS, type FiltrosMapa as Filtros } from '@/lib/mapaFiltros';

interface Props {
  filtros: Filtros;
  onChange: (f: Filtros) => void;
  opcoes: { blocos: string[]; andares: string[]; tipologias: string[]; vagas: string[] };
  /** Status que a pessoa enxerga (bloqueada só para quem gerencia o mapa). */
  statusDisponiveis: UnidadeStatus[];
  /** Tipologia e vagas vêm do CV unidade por unidade: só são buscadas ao abrir esses filtros. */
  carregandoDetalhes: boolean;
  onAbrirFiltroDoCv: () => void;
  mostrando: number;
  total: number;
}

const STATUS_ATIVO: Record<string, string> = {
  disponivel: 'bg-emerald-500 text-white border-emerald-500 hover:bg-emerald-600',
  reservada: 'bg-amber-400 text-black border-amber-400 hover:bg-amber-500',
  vendida: 'bg-rose-500 text-white border-rose-500 hover:bg-rose-600',
  bloqueada: 'bg-gray-400 text-white border-gray-400 hover:bg-gray-500',
  em_processo: 'bg-blue-500 text-white border-blue-500 hover:bg-blue-600',
};

const alternar = <T,>(lista: T[], item: T) =>
  lista.includes(item) ? lista.filter((i) => i !== item) : [...lista, item];

function SelecaoMultipla({
  rotulo, opcoes, marcados, onChange, carregando, onAbrir,
}: {
  rotulo: string;
  opcoes: string[];
  marcados: string[];
  onChange: (m: string[]) => void;
  carregando?: boolean;
  onAbrir?: () => void;
}) {
  return (
    <Popover onOpenChange={(aberto) => { if (aberto) onAbrir?.(); }}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className={`h-8 gap-1 ${marcados.length ? 'border-primary text-primary' : ''}`}>
          {rotulo}{marcados.length > 0 && ` (${marcados.length})`}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        {carregando ? (
          <p className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Buscando dados no CV...
          </p>
        ) : opcoes.length === 0 ? (
          <p className="p-2 text-xs text-muted-foreground">Nenhuma opção.</p>
        ) : (
          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {opcoes.map((o) => (
              <label key={o} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
                <Checkbox checked={marcados.includes(o)} onCheckedChange={() => onChange(alternar(marcados, o))} />
                {o}
              </label>
            ))}
          </div>
        )}
        {marcados.length > 0 && (
          <Button variant="ghost" size="sm" className="mt-1 h-7 w-full text-xs" onClick={() => onChange([])}>
            Limpar
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Barra de filtros do Mapa de Disponibilidade. */
export function FiltrosMapa({
  filtros, onChange, opcoes, statusDisponiveis, carregandoDetalhes, onAbrirFiltroDoCv, mostrando, total,
}: Props) {
  const ativos = contarFiltrosMapa(filtros);
  const set = (parcial: Partial<Filtros>) => onChange({ ...filtros, ...parcial });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs uppercase text-muted-foreground">Status</span>
        {statusDisponiveis.map((s) => {
          const ativo = filtros.status.includes(s);
          return (
            <Button
              key={s}
              variant="outline"
              size="sm"
              className={`h-7 rounded-full px-3 text-xs ${ativo ? STATUS_ATIVO[s] ?? '' : ''}`}
              onClick={() => set({ status: alternar(filtros.status, s) })}
            >
              {STATUS_LABEL[s]}
            </Button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <SelecaoMultipla rotulo="Bloco" opcoes={opcoes.blocos} marcados={filtros.blocos} onChange={(blocos) => set({ blocos })} />
        <SelecaoMultipla rotulo="Andar" opcoes={opcoes.andares} marcados={filtros.andares} onChange={(andares) => set({ andares })} />
        <SelecaoMultipla
          rotulo="Tipologia"
          opcoes={opcoes.tipologias}
          marcados={filtros.tipologias}
          onChange={(tipologias) => set({ tipologias })}
          carregando={carregandoDetalhes}
          onAbrir={onAbrirFiltroDoCv}
        />
        <SelecaoMultipla
          rotulo="Vagas"
          opcoes={opcoes.vagas}
          marcados={filtros.vagas}
          onChange={(vagas) => set({ vagas })}
          carregando={carregandoDetalhes}
          onAbrir={onAbrirFiltroDoCv}
        />
        <div className="flex items-end gap-1.5">
          <div className="w-36">
            <span className="text-[10px] uppercase text-muted-foreground">Valor mínimo</span>
            <CurrencyInput
              className="h-8"
              value={filtros.valorMin ?? 0}
              onChange={(v) => set({ valorMin: v > 0 ? v : null })}
            />
          </div>
          <div className="w-36">
            <span className="text-[10px] uppercase text-muted-foreground">Valor máximo</span>
            <CurrencyInput
              className="h-8"
              value={filtros.valorMax ?? 0}
              onChange={(v) => set({ valorMax: v > 0 ? v : null })}
            />
          </div>
        </div>
        {ativos > 0 && (
          <Button variant="ghost" size="sm" className="h-8 gap-1" onClick={() => onChange(FILTROS_MAPA_VAZIOS)}>
            <FilterX className="h-3.5 w-3.5" /> Limpar filtros
          </Button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Mostrando <b className="text-foreground">{mostrando}</b> de {total} unidades
      </p>
    </div>
  );
}
