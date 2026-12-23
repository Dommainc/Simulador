import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PENDENCIAS, type PendenciaVenda } from '@/lib/tiposDeVenda';
import type { DetalhePendencias, DetalhePendencia } from '@/lib/termoVendaFutura';

export const LIMITE_PROVIDENCIA = 200;

/** Só as pendências marcadas, sem o detalhe das que foram desmarcadas. */
export function detalheDasMarcadas(pendencias: PendenciaVenda[], detalhe: DetalhePendencias | undefined): DetalhePendencias {
  const saida: DetalhePendencias = {};
  for (const p of pendencias) if (detalhe?.[p]) saida[p] = detalhe[p];
  return saida;
}

interface Props {
  pendencias: PendenciaVenda[];
  detalhe: DetalhePendencias | undefined;
  onChange: (detalhe: DetalhePendencias) => void;
}

/**
 * Providência e prazo-limite de cada pendência da Venda Futura, preenchidos no diálogo de tipo
 * de venda. Saem na tabela do termo de ciência do PDF.
 */
export function PendenciasDetalhe({ pendencias, detalhe, onChange }: Props) {
  const marcadas = PENDENCIAS.filter((p) => pendencias.includes(p.valor));
  if (marcadas.length === 0) return null;

  const mudar = (p: PendenciaVenda, campo: keyof DetalhePendencia, valor: string) => {
    const atual = detalhe?.[p] ?? { providencia: '', prazo: '' };
    onChange({ ...detalheDasMarcadas(pendencias, detalhe), [p]: { ...atual, [campo]: valor } });
  };

  return (
    <div className="space-y-3">
      {marcadas.map((p) => (
        <div key={p.valor} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_150px] items-end">
          <p className="text-sm font-medium text-[#0d1b33] sm:col-span-2">{p.rotulo}</p>
          <div className="space-y-1">
            <Label htmlFor={`prov-${p.valor}`} className="text-xs">Providência necessária</Label>
            <Input
              id={`prov-${p.valor}`}
              value={detalhe?.[p.valor]?.providencia ?? ''}
              maxLength={LIMITE_PROVIDENCIA}
              placeholder="Ex.: quitar a dívida e trazer a certidão"
              onChange={(e) => mudar(p.valor, 'providencia', e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`prazo-${p.valor}`} className="text-xs">Prazo-limite</Label>
            <Input
              id={`prazo-${p.valor}`}
              type="date"
              value={detalhe?.[p.valor]?.prazo ?? ''}
              onChange={(e) => mudar(p.valor, 'prazo', e.target.value)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
