import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Calculator,
  CheckCircle,
  AlertTriangle,
  FileDown,
  Wand2,
  PenLine,
  TrendingUp,
  Percent,
} from 'lucide-react';
import {
  generateMCMVFlow,
  MCMV_AUTO_BANDS,
  MCMV_MANUAL_BANDS,
  type MCMVBand,
  type MCMVInputs,
  type MCMVFlowRow,
  type MCMVSummary,
  calcularValorADistribuir,
} from '@/lib/mcmvCalculations';
import { formatCurrency, formatPercentage } from '@/lib/calculations';

interface MCMVCalculationsViewProps {
  inputs: MCMVInputs;
}

export function MCMVCalculationsView({ inputs }: MCMVCalculationsViewProps) {
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');
  const [customPercentages, setCustomPercentages] = useState<number[]>(
    MCMV_MANUAL_BANDS.map((b) => b.percentage)
  );

  const bands: MCMVBand[] = useMemo(() => {
    if (mode === 'auto') return MCMV_AUTO_BANDS;
    return MCMV_MANUAL_BANDS.map((band, i) => ({
      ...band,
      percentage: customPercentages[i] ?? band.percentage,
    }));
  }, [mode, customPercentages]);

  const { flow, summary } = useMemo(
    () => generateMCMVFlow(inputs, bands),
    [inputs, bands]
  );

  const percentageSum = bands.reduce((s, b) => s + b.percentage, 0);
  const percentageValid = Math.abs(percentageSum - 100) < 0.01;

  const commitmentLimit = inputs.temFiador ? 35 : 30;
  const hasOverCommitment = flow.some((r) => r.incomeCommitmentPct > commitmentLimit);

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-2 border-primary/30">
          <CardContent className="pt-4 text-center space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Valor a Distribuir
            </p>
            <p className="text-2xl font-bold text-primary font-mono">
              {formatCurrency(summary.valorADistribuir)}
            </p>
          </CardContent>
        </Card>

        <Card className={`border-2 ${summary.isBalanced ? 'border-success' : 'border-destructive'}`}>
          <CardContent className="pt-4 text-center space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Prova Real (Soma Parcelas)
            </p>
            <div className="flex items-center justify-center gap-2">
              {summary.isBalanced ? (
                <Badge variant="outline" className="bg-success/10 text-success border-success gap-1 text-lg px-3 py-1">
                  <CheckCircle className="h-4 w-4" />
                  Zerado ✅
                </Badge>
              ) : (
                <Badge variant="destructive" className="gap-1 text-lg px-3 py-1">
                  <AlertTriangle className="h-4 w-4" />
                  {formatCurrency(Math.abs(summary.difference))} ❌
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-4 text-center space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Total Fase de Obra
            </p>
            <p className="text-2xl font-bold font-mono">
              {formatCurrency(summary.totalConstructionFee)}
            </p>
          </CardContent>
        </Card>

        <Card className={`border-2 ${summary.constructionFeeOverSaleValuePct <= 100 ? 'border-success' : 'border-destructive'}`}>
          <CardContent className="pt-4 text-center space-y-1">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Fase de Obra / Valor Venda
            </p>
            <p className={`text-2xl font-bold font-mono ${summary.constructionFeeOverSaleValuePct <= 100 ? 'text-success' : 'text-destructive'}`}>
              {formatPercentage(summary.constructionFeeOverSaleValuePct, 2)}
            </p>
            <p className="text-xs text-muted-foreground">
              {summary.constructionFeeOverSaleValuePct <= 100 ? 'Dentro do ideal ✅' : 'Acima de 100% ⚠️'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Mode Toggle + Manual Band Editor */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calculator className="h-5 w-5 text-primary" />
              Fluxo de Pagamento MCMV — 48 Parcelas
            </CardTitle>
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Modo:</span>
              <ToggleGroup
                type="single"
                value={mode}
                onValueChange={(v) => { if (v) setMode(v as 'auto' | 'manual'); }}
                className="border rounded-lg p-1"
              >
                <ToggleGroupItem
                  value="auto"
                  className="gap-2 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                >
                  <Wand2 className="h-4 w-4" />
                  Automático (MCMV)
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="manual"
                  className="gap-2 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                >
                  <PenLine className="h-4 w-4" />
                  Manual
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Band editor for manual mode */}
          {mode === 'manual' && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                💡 Edite os percentuais de cada faixa. A soma deve ser 100%.
              </p>
              <div className="grid grid-cols-5 gap-3">
                {MCMV_MANUAL_BANDS.map((band, i) => (
                  <div key={band.label} className="space-y-1">
                    <Label className="text-xs">{band.label} ({band.startMonth}-{band.endMonth})</Label>
                    <div className="relative">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step={0.5}
                        value={customPercentages[i]}
                        onChange={(e) => {
                          const next = [...customPercentages];
                          next[i] = parseFloat(e.target.value) || 0;
                          setCustomPercentages(next);
                        }}
                        className="pr-8 h-9 text-sm font-mono"
                      />
                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">%</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className={`text-sm font-medium flex items-center gap-2 ${percentageValid ? 'text-success' : 'text-destructive'}`}>
                <Percent className="h-4 w-4" />
                Soma: {percentageSum.toFixed(1)}%
                {percentageValid ? ' ✅' : ' — Deve ser 100%'}
              </div>
            </div>
          )}

          {/* Band summary for auto mode */}
          {mode === 'auto' && (
            <div className="flex flex-wrap gap-2">
              {MCMV_AUTO_BANDS.map((band) => (
                <Badge key={band.label} variant="outline" className="font-mono text-xs">
                  {band.label}: {band.percentage}% ({band.parcels}x)
                </Badge>
              ))}
            </div>
          )}

          {/* Flow Table */}
          <div className="rounded-md border overflow-hidden">
            <div className="max-h-[500px] overflow-auto">
              <table className="table-flow">
                <thead className="sticky top-0 z-50 bg-primary shadow-sm">
                  <tr>
                    <th className="w-14 text-left text-primary-foreground border-b-2 border-primary-foreground/20">Mês</th>
                    <th className="w-14 text-left text-primary-foreground border-b-2 border-primary-foreground/20">Nº</th>
                    <th className="text-left text-primary-foreground border-b-2 border-primary-foreground/20">Faixa</th>
                    <th className="text-right text-primary-foreground border-b-2 border-primary-foreground/20">Parcela Entrada</th>
                    <th className="text-right text-primary-foreground border-b-2 border-primary-foreground/20">Fase de Obra</th>
                    <th className="text-right font-bold text-primary-foreground border-b-2 border-primary-foreground/20">Total</th>
                    <th className="text-right text-primary-foreground border-b-2 border-primary-foreground/20">% Renda</th>
                  </tr>
                </thead>
                <tbody>
                  {flow.map((row) => {
                    const isOverLimit = row.incomeCommitmentPct > commitmentLimit;
                    return (
                      <tr
                        key={row.month}
                        className={`h-10 ${isOverLimit ? 'bg-destructive/10' : ''}`}
                      >
                        <td className="font-mono text-left text-sm">{row.month}</td>
                        <td className="font-mono text-left text-sm">{row.installmentNumber}</td>
                        <td className="text-sm">{row.bandLabel}</td>
                        <td className="text-right font-mono text-sm">
                          {row.entryPayment > 0 ? formatCurrency(row.entryPayment) : '-'}
                        </td>
                        <td className="text-right font-mono text-sm">
                          {row.constructionFee > 0 ? formatCurrency(row.constructionFee) : '-'}
                        </td>
                        <td className="text-right font-mono font-bold text-sm">
                          {formatCurrency(row.total)}
                        </td>
                        <td className="text-right">
                          <Badge
                            variant={isOverLimit ? 'destructive' : 'outline'}
                            className="text-xs"
                          >
                            {formatPercentage(row.incomeCommitmentPct, 1)}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Over commitment warning */}
          {hasOverCommitment && (
            <Alert variant="default" className="border-warning bg-warning/10">
              <AlertTriangle className="h-4 w-4 text-warning" />
              <AlertTitle className="text-warning">Aviso de Comprometimento</AlertTitle>
              <AlertDescription>
                Alguns meses excedem o limite de {commitmentLimit}% de comprometimento de renda.
                {!inputs.temFiador && ' Considere adicionar um fiador para aumentar o limite para 35%.'}
              </AlertDescription>
            </Alert>
          )}

          <p className="text-xs text-muted-foreground italic">
            A Taxa de Obra é estimada com crescimento composto de 6,4% a.m. a partir do mês 4 (11,5% da 1ª prestação).
            Meses 41-48 utilizam o valor integral da 1ª prestação.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
