import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FileWarning } from 'lucide-react';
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
  somenteLeitura?: boolean;
  /** Sem o cartão e com o campo em uma linha só: usado dentro do diálogo de tipo de venda. */
  compacto?: boolean;
}

/** Providência e prazo-limite de cada pendência da Venda Futura: saem na tabela do termo de ciência do PDF. */
export function PendenciasDetalhe({ pendencias, detalhe, onChange, somenteLeitura, compacto }: Props) {
  const marcadas = PENDENCIAS.filter((p) => pendencias.includes(p.valor));
  if (marcadas.length === 0) return null;

  const mudar = (p: PendenciaVenda, campo: keyof DetalhePendencia, valor: string) => {
    const atual = detalhe?.[p] ?? { providencia: '', prazo: '' };
    onChange({ ...detalheDasMarcadas(pendencias, detalhe), [p]: { ...atual, [campo]: valor } });
  };

  const linhas = (
    <div className="space-y-3">
      {marcadas.map((p) => (
        <div
          key={p.valor}
          className={
            compacto
              ? 'grid grid-cols-1 gap-2 sm:grid-cols-[1fr_150px] items-end'
              : 'grid grid-cols-1 md:grid-cols-[180px_1fr_170px] gap-3 items-end'
          }
        >
          {compacto ? (
            <>
              <p className="text-sm font-medium text-[#0d1b33] sm:col-span-2">{p.rotulo}</p>
              <div className="space-y-1">
                <Label htmlFor={`prov-${p.valor}`} className="text-xs">Providência necessária</Label>
                <Input
                  id={`prov-${p.valor}`}
                  value={detalhe?.[p.valor]?.providencia ?? ''}
                  maxLength={LIMITE_PROVIDENCIA}
                  disabled={somenteLeitura}
                  placeholder="Ex.: quitar a dívida e trazer a certidão"
                  onChange={(e) => mudar(p.valor, 'providencia', e.target.value)}
                />
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-medium pb-2">{p.rotulo}</p>
              <div className="space-y-1">
                <Label htmlFor={`prov-${p.valor}`} className="text-xs">Providência necessária</Label>
                <Input
                  id={`prov-${p.valor}`}
                  value={detalhe?.[p.valor]?.providencia ?? ''}
                  maxLength={LIMITE_PROVIDENCIA}
                  disabled={somenteLeitura}
                  placeholder="Ex.: quitar a dívida e trazer a certidão"
                  onChange={(e) => mudar(p.valor, 'providencia', e.target.value)}
                />
              </div>
            </>
          )}
          <div className="space-y-1">
            <Label htmlFor={`prazo-${p.valor}`} className="text-xs">Prazo-limite</Label>
            <Input
              id={`prazo-${p.valor}`}
              type="date"
              value={detalhe?.[p.valor]?.prazo ?? ''}
              disabled={somenteLeitura}
              onChange={(e) => mudar(p.valor, 'prazo', e.target.value)}
            />
          </div>
        </div>
      ))}
    </div>
  );

  if (compacto) return linhas;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <FileWarning className="h-5 w-5 text-primary" />
          Termo de ciência: providências e prazos
        </CardTitle>
        <p className="text-sm text-muted-foreground">Saem na tabela do termo de ciência do PDF. O que ficar em branco sai em branco.</p>
      </CardHeader>
      <CardContent>{linhas}</CardContent>
    </Card>
  );
}
