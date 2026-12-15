import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FilterX } from 'lucide-react';
import { ROTULO_FILTRO_ASSINATURA, type AssinaturaFiltro } from '@/lib/assinatura';
import {
  ROTULO_STATUS,
  type FiltrosRegistros,
  type StatusFiltro,
} from '@/lib/filtrosRegistros';

interface Props {
  filtros: FiltrosRegistros;
  onChange: (parcial: Partial<FiltrosRegistros>) => void;
  onLimpar: () => void;
  filtrosAtivos: number;
  /** Corretor e imobiliária só fazem sentido para quem vê simulações de outras pessoas. */
  veEquipe: boolean;
  corretores: { id: string; nome: string }[];
  imobiliarias: string[];
  /** Filtro de assinatura eletrônica; ausente, o campo não aparece. */
  filtroAssinatura?: AssinaturaFiltro;
  onFiltroAssinatura?: (valor: AssinaturaFiltro) => void;
}

/** Filtros adicionais das listas de simulações (Meus Registros e painel administrativo). */
export function FiltrosRegistrosCampos({
  filtros, onChange, onLimpar, filtrosAtivos, veEquipe, corretores, imobiliarias, filtroAssinatura, onFiltroAssinatura,
}: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 px-5 py-4 border-b bg-muted/20">
      <div className="space-y-1">
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Status</label>
        <Select value={filtros.status} onValueChange={(v) => onChange({ status: v as StatusFiltro })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            {(Object.keys(ROTULO_STATUS) as Exclude<StatusFiltro, 'todos'>[]).map((st) => (
              <SelectItem key={st} value={st}>{ROTULO_STATUS[st]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filtroAssinatura !== undefined && onFiltroAssinatura && (
        <div className="space-y-1">
          <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Assinatura</label>
          <Select value={filtroAssinatura} onValueChange={(v) => onFiltroAssinatura(v as AssinaturaFiltro)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(ROTULO_FILTRO_ASSINATURA) as AssinaturaFiltro[]).map((k) => (
                <SelectItem key={k} value={k}>{ROTULO_FILTRO_ASSINATURA[k]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-1">
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Criada entre</label>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="Criada a partir de"
            value={filtros.de}
            max={filtros.ate || undefined}
            onChange={(e) => onChange({ de: e.target.value })}
          />
          <span className="text-xs text-muted-foreground">e</span>
          <Input
            type="date"
            aria-label="Criada até"
            value={filtros.ate}
            min={filtros.de || undefined}
            onChange={(e) => onChange({ ate: e.target.value })}
          />
        </div>
      </div>

      {veEquipe && (
        <div className="space-y-1">
          <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Criado por</label>
          <Select value={filtros.criadoPor} onValueChange={(v) => onChange({ criadoPor: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os criadores</SelectItem>
              {corretores.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {veEquipe && (
        <div className="space-y-1">
          <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Corretor</label>
          <Select value={filtros.corretor} onValueChange={(v) => onChange({ corretor: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os corretores</SelectItem>
              {corretores.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {veEquipe && (
        <div className="space-y-1">
          <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Imobiliária</label>
          <Select value={filtros.imobiliaria} onValueChange={(v) => onChange({ imobiliaria: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas as imobiliárias</SelectItem>
              {imobiliarias.map((nome) => (
                <SelectItem key={nome} value={nome}>{nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-1">
        <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Valor de venda (R$)</label>
        <div className="flex items-center gap-2">
          <Input
            inputMode="decimal"
            placeholder="mínimo"
            aria-label="Valor de venda mínimo"
            value={filtros.valorMin}
            onChange={(e) => onChange({ valorMin: e.target.value })}
          />
          <span className="text-xs text-muted-foreground">a</span>
          <Input
            inputMode="decimal"
            placeholder="máximo"
            aria-label="Valor de venda máximo"
            value={filtros.valorMax}
            onChange={(e) => onChange({ valorMax: e.target.value })}
          />
        </div>
      </div>

      <div className="flex items-end">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5"
          disabled={filtrosAtivos === 0}
          onClick={onLimpar}
        >
          <FilterX className="h-4 w-4" />
          Limpar filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ''}
        </Button>
      </div>
    </div>
  );
}
