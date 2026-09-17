import { useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts';
import type { ManualFlowRow } from '@/hooks/useManualFlowEditor';
import { entradaDoMes, taxaObraDoMes } from '@/lib/parcelasEntrada';
import { formatCurrency } from '@/lib/calculations';

interface FlowChartProps {
  flow: ManualFlowRow[];
  monthlyIncomeCeiling: number;
  totalFamilyIncome: number;
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  const total = payload.reduce((s: number, p: any) => s + (p.value || 0), 0);
  return (
    <div className="bg-popover border border-border rounded-lg p-3 shadow-lg text-sm">
      <p className="font-semibold text-foreground mb-2">Mês {label}</p>
      {payload.map((p: any) => (
        <div key={p.name} className="flex justify-between gap-4">
          <span style={{ color: p.color }}>{p.name}</span>
          <span className="font-mono">{formatCurrency(p.value)}</span>
        </div>
      ))}
      <div className="flex justify-between gap-4 mt-2 pt-2 border-t border-border font-semibold">
        <span>Total</span>
        <span className="font-mono">{formatCurrency(total)}</span>
      </div>
    </div>
  );
};

export function FlowChart({ flow, monthlyIncomeCeiling, totalFamilyIncome }: FlowChartProps) {
  // Não há mais um prazo configurado para limitar o gráfico: mostra até o último
  // mês com algum valor lançado (entrada, taxa de obra ou prestação). Sem isso o
  // gráfico exibiria o horizonte inteiro do fluxo (60+ meses), a maioria vazia.
  //
  // entradaDoMes/taxaObraDoMes (lib/parcelasEntrada) são a mesma leitura que a
  // tabela de fluxo mensal usa — inclui o que foi digitado na coluna Entrada
  // (manualProSoluto), que este gráfico antes ignorava.
  const ultimoMesRelevante = useMemo(() => {
    const comValor = flow.filter((row) => entradaDoMes(row) > 0 || taxaObraDoMes(row) > 0);
    return comValor.length > 0 ? Math.max(...comValor.map((row) => row.month)) : flow.length;
  }, [flow]);

  const chartData = useMemo(() =>
    flow.slice(0, ultimoMesRelevante).map((row, i) => ({
      month: i + 1,
      proSoluto: Math.round(entradaDoMes(row)),
      taxaObra: Math.round(taxaObraDoMes(row)),
      total: Math.round(entradaDoMes(row) + taxaObraDoMes(row)),
    }))
  , [flow, ultimoMesRelevante]);

  return (
    <div className="w-full h-[320px]">
      <ResponsiveContainer width="100%" height="100%" debounce={ultimoMesRelevante > 36 ? 6 : 10}>
        <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
            interval={ultimoMesRelevante > 36 ? 5 : 2}
            label={{ value: 'Meses', position: 'insideBottom', offset: -2, fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
          />
          <YAxis
            tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
            tickFormatter={(v: number) => `R$${(v / 1000).toFixed(0)}k`}
            width={52}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.5 }} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="proSoluto" stackId="a" name="Pró-Soluto" fill="hsl(var(--primary))" radius={[0, 0, 0, 0]} />
          <Bar dataKey="taxaObra" stackId="a" name="Taxa de Obra" fill="hsl(var(--accent))" radius={[2, 2, 0, 0]} />
          <ReferenceLine y={monthlyIncomeCeiling} stroke="hsl(var(--destructive))" strokeDasharray="6 3" label={{ value: 'Teto', fill: 'hsl(var(--destructive))', fontSize: 10 }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
