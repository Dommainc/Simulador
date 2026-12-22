import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { useToast } from '@/hooks/use-toast';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { useManualFlowEditor } from '@/hooks/useManualFlowEditor';
import { calculateProSolutoSummary, generateIncomeBasedProSolutoFlow } from '@/lib/proSolutoCalculations';
import { formatCurrency, formatDateFull, formatPercentage } from '@/lib/calculations';
import {
  LIMITE_PADRAO_PARCELAS_ENTRADA,
  MES_MAXIMO_FLUXO,
  entradaDoMes,
  lancamentoExcedeLimite,
  linhasVisiveis,
  mesDentroDoPrazo,
  parcelasDisponiveis,
  taxaObraDoMes,
} from '@/lib/parcelasEntrada';
import { BarraParcelasEntrada } from '@/components/wizard/steps/BarraParcelasEntrada';
import type { ApprovalLetter, Property, SimulationParams } from '@/types/proposal';
import type { LinhaFluxoRapido } from '@/lib/pdfSimulacaoRapida';

interface Props {
  property: Property;
  approvalLetter: ApprovalLetter;
  simulationParams: SimulationParams;
  renda: number;
  /** Recebe o fluxo como está na tela, para o PDF. Não dispara nova renderização. */
  onFluxo?: (linhas: LinhaFluxoRapido[]) => void;
}

/**
 * Fluxo mês a mês da simulação rápida: as mesmas regras da etapa Cálculos (taxa de obra
 * do cronograma do empreendimento, prestação do financiamento, limite e prazo de parcelas
 * de entrada), numa tabela reduzida. Nada é salvo.
 */
export function FluxoRapido({ property, approvalLetter, simulationParams, renda, onFluxo }: Props) {
  const { toast } = useToast();
  const { getById, isLoading } = useEmpreendimentoData();
  const empreendimento = useMemo(() => getById(property.empreendimento_id || ''), [property.empreendimento_id, getById]);
  const aguardando = !!property.empreendimento_id && isLoading;

  const summary = useMemo(
    () => calculateProSolutoSummary(property, approvalLetter, simulationParams),
    [property, approvalLetter, simulationParams],
  );

  const [mesesFluxo, setMesesFluxo] = useState(0);
  const flowResult = useMemo(
    () => generateIncomeBasedProSolutoFlow(summary, simulationParams, renda, property, empreendimento, mesesFluxo),
    [summary, simulationParams, renda, property, empreendimento, mesesFluxo],
  );
  const { flow: originalFlow, monthlyIncomeCeiling, commitmentPercentage } = flowResult;

  const editor = useManualFlowEditor({
    originalFlow,
    proSolutoReal: summary.proSolutoReal,
    monthlyIncomeCeiling,
    totalFamilyIncome: renda,
    initialManualState: null,
  });
  const { isManualMode, setIsManualMode, updateRow, limparParcela, limparTodas, lancarParcela, lancarSerie, redistributeBalance, syncEncargosAutomaticos, balanceSummary, getDisplayFlow } = editor;

  useEffect(() => {
    if (aguardando) return;
    if (!isManualMode) setIsManualMode(true);
  }, [aguardando, isManualMode, setIsManualMode]);

  useEffect(() => {
    if (aguardando || !isManualMode) return;
    syncEncargosAutomaticos(originalFlow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalFlow]);

  // Série ou parcela além do fim do fluxo: estende o fluxo e só então aplica.
  const [pendente, setPendente] = useState<{ ate: number; aplicar: () => void } | null>(null);
  const estenderEAplicar = (ate: number, aplicar: () => void) => {
    const fim = Math.min(ate, MES_MAXIMO_FLUXO);
    if (fim <= originalFlow.length) return aplicar();
    setPendente({ ate: fim, aplicar });
    setMesesFluxo(fim);
  };
  useEffect(() => {
    if (pendente && originalFlow.length >= pendente.ate) {
      pendente.aplicar();
      setPendente(null);
    }
  }, [pendente, originalFlow]);

  const displayFlow = getDisplayFlow();
  useEffect(() => {
    onFluxo?.(displayFlow.map((row) => ({
      month: row.month,
      date: row.date,
      entrada: entradaDoMes(row),
      taxa: taxaObraDoMes(row),
      financiamento: !!row.isFinancingInstallmentMonth,
    })));
  });
  const limiteParcelas = empreendimento?.maxParcelasEntrada ?? LIMITE_PADRAO_PARCELAS_ENTRADA;
  const [versaoEntrada, setVersaoEntrada] = useState(0);
  const limiteAtingido = parcelasDisponiveis(displayFlow, limiteParcelas) === 0;
  const semVagaNoMes = (mes: number) => limiteAtingido || !mesDentroDoPrazo(mes, limiteParcelas);

  const recusarLancamento = () => {
    setVersaoEntrada((v) => v + 1);
    toast({
      variant: 'destructive',
      title: 'Limite de parcelas atingido',
      description: `Este empreendimento permite até ${limiteParcelas} parcelas de entrada, até o mês ${limiteParcelas}.`,
    });
  };
  const lancarNaCelula = (mes: number, valor: number) => {
    if (lancamentoExcedeLimite(displayFlow, mes, valor, limiteParcelas)) return recusarLancamento();
    updateRow(mes, 'proSoluto', valor);
  };

  if (aguardando) {
    return (
      <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Carregando dados do empreendimento...
      </div>
    );
  }

  const linhas = linhasVisiveis(displayFlow, true);
  let anoAnterior = '';

  return (
    <div className="space-y-3">
      <BarraParcelasEntrada
        fluxo={displayFlow}
        proSolutoTotal={balanceSummary.totalProSolutoToPay}
        limiteParcelas={limiteParcelas}
        onCriarSerie={(p) => estenderEAplicar(p.mesInicial + p.quantidade - 1, () => lancarSerie(p))}
        onLancarParcela={(mes, valor) => estenderEAplicar(mes, () => lancarParcela(mes, valor))}
        onLimparTodas={limparTodas}
      />

      <div
        className={`flex items-center justify-between rounded-lg border-2 px-3 py-2 ${
          balanceSummary.isBalanced ? 'border-success bg-success/5' : 'border-destructive bg-destructive/5'
        }`}
      >
        <span className="text-sm font-medium">Saldo a distribuir</span>
        <span className={`font-mono text-base font-bold ${balanceSummary.isBalanced ? 'text-success' : 'text-destructive'}`}>
          {formatCurrency(Math.abs(balanceSummary.remainingBalance))}
          <span className="ml-1 text-xs font-normal">
            {balanceSummary.isBalanced ? '✓ Equilibrado' : balanceSummary.remainingBalance > 0 ? '(restante)' : '(excedente)'}
          </span>
        </span>
      </div>

      <p className="text-xs text-muted-foreground">
        Até {limiteParcelas} parcelas de entrada, até o mês {limiteParcelas} (regra do empreendimento). Teto de {commitmentPercentage}% da renda:{' '}
        {renda > 0 ? formatCurrency(monthlyIncomeCeiling) : 'informe a renda'}.
      </p>

      <div className="overflow-hidden rounded-md border">
        <div className="max-h-[560px] overflow-auto">
          <table className="table-flow w-full text-sm">
            <thead className="sticky top-0 z-10" style={{ backgroundColor: '#034D98' }}>
              <tr className="h-10">
                <th className="w-16 border-b-2 border-white/20 px-2 text-center font-bold text-white">Mês</th>
                <th className="w-32 border-b-2 border-white/20 px-2 text-center font-bold text-white">Data</th>
                <th className="w-64 border-b-2 border-white/20 px-2 text-center font-bold text-white">Entrada</th>
                <th className="w-44 border-b-2 border-white/20 px-2 text-center font-bold text-white">Taxa de obra</th>
                <th className="w-44 border-b-2 border-white/20 px-2 text-right font-bold text-white">Total</th>
                <th className="w-32 border-b-2 border-white/20 px-2 text-right font-bold text-white">Compr.</th>
                <th className="w-24 border-b-2 border-white/20 px-2 text-center font-bold text-white" />
              </tr>
            </thead>
            <tbody>
              {linhas.flatMap((row) => {
                const ano = new Date(row.date + 'T12:00:00').getFullYear().toString();
                const saida: React.ReactNode[] = [];
                if (ano !== anoAnterior) {
                  anoAnterior = ano;
                  saida.push(
                    <tr key={`ano-${ano}`}>
                      <td colSpan={7} className="px-2 py-1">
                        <span className="inline-block rounded px-3 py-0.5 text-xs font-bold text-white" style={{ backgroundColor: '#034D98' }}>{ano}</span>
                      </td>
                    </tr>,
                  );
                }
                const entrada = entradaDoMes(row);
                const taxa = taxaObraDoMes(row);
                const total = entrada + taxa;
                const compr = renda > 0 ? (total / renda) * 100 : 0;
                const estoura = compr > commitmentPercentage || row.isConstructionFeeOverLimit;
                saida.push(
                  <tr
                    key={row.month}
                    className={`h-12 ${row.isFinancingInstallmentMonth ? 'border-l-2 border-blue-400' : estoura ? 'bg-destructive/20 text-destructive' : ''}`}
                    style={row.isFinancingInstallmentMonth ? { backgroundColor: '#DBEAFE' } : undefined}
                    title={row.isFinancingInstallmentMonth ? 'Prestação de financiamento' : row.notes || undefined}
                  >
                    <td className="px-2 text-center font-mono">{row.month}</td>
                    <td className="px-2 text-center font-mono text-[13px]">{formatDateFull(row.date)}</td>
                    <td className="px-2 text-center">
                      {semVagaNoMes(row.month) && entrada <= 0 ? (
                        <span className="font-mono text-muted-foreground">—</span>
                      ) : (
                        <CurrencyInput
                          key={`${row.month}-${versaoEntrada}`}
                          value={Math.round(entrada * 100) / 100}
                          onChange={(v) => lancarNaCelula(row.month, Math.round(v * 100) / 100)}
                          className="h-9 w-full text-sm font-semibold"
                          maxDigits={8}
                        />
                      )}
                    </td>
                    <td className="px-2 text-center font-mono">{taxa > 0 ? formatCurrency(Math.round(taxa * 100) / 100) : '—'}</td>
                    <td className="px-2 text-right font-mono font-bold">{formatCurrency(Math.round(total * 100) / 100)}</td>
                    <td className="px-2 text-right">
                      <Badge variant={estoura ? 'destructive' : 'outline'} className="text-[11px]">
                        {formatPercentage(compr, 1)}
                      </Badge>
                    </td>
                    <td className="text-center">
                      <div className="flex items-center justify-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-primary"
                          title="Redistribuir o saldo restante aqui"
                          disabled={balanceSummary.isBalanced || (semVagaNoMes(row.month) && entrada <= 0)}
                          onClick={() => {
                            const novo = Math.round((entrada + balanceSummary.remainingBalance) * 100) / 100;
                            if (lancamentoExcedeLimite(displayFlow, row.month, novo, limiteParcelas)) return recusarLancamento();
                            redistributeBalance(row.month);
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Limpar a parcela de entrada deste mês"
                          disabled={entrada <= 0}
                          onClick={() => limparParcela(row.month)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>,
                );
                return saida;
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
