import { useState, useMemo, useEffect, useRef } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Calculator,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  DollarSign,
  FileDown,
  Percent,
  Target,
  PenLine,
  Lock,
  Trash2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  calculateProSolutoSummary,
  generateIncomeBasedProSolutoFlow,
} from '@/lib/proSolutoCalculations';
import {
  calculateTotalFamilyIncome,
  formatCurrency,
  formatPercentage,
  formatDateFull,
  clampDay,
} from '@/lib/calculations';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { useToast } from '@/hooks/use-toast';
import { useManualFlowEditor, type ManualFlowRow } from '@/hooks/useManualFlowEditor';
import { resumoEntrada, linhasVisiveis, entradaDoMes, taxaObraDoMes, lancamentoExcedeLimite, parcelasDisponiveis, mesDentroDoPrazo, LIMITE_PADRAO_PARCELAS_ENTRADA, MES_MAXIMO_FLUXO, contarParcelas, serieInicialMaxima } from '@/lib/parcelasEntrada';
import { FlowBalanceSummary } from './FlowBalanceSummary';
import { BarraParcelasEntrada } from './BarraParcelasEntrada';
import { FlowChart } from './FlowChart';
import { tipoDaSimulacao } from '@/lib/tiposDeVenda';

interface CalculationsStepProps {
  /** Simulação nova (não salva nem duplicada): a entrada já vem parcelada no máximo do empreendimento. */
  simulacaoNova?: boolean;
}

export function CalculationsStep({ simulacaoNova = false }: CalculationsStepProps = {}) {
  const { state, dispatch } = useProposal();
  const { clients, approval_letter, simulation_params, property, intermediary } = state.proposal;
  // Venda Direta não passa por análise de crédito: sem teto/comprometimento de renda,
  // taxa de obra nem prestação de financiamento.
  const ehDireta = tipoDaSimulacao(simulation_params) === 'direta';

  const totalIncome = useMemo(() => calculateTotalFamilyIncome(clients), [clients]);

  const summary = useMemo(
    () => calculateProSolutoSummary(property, approval_letter, simulation_params),
    [property, approval_letter, simulation_params]
  );

  const { getById: getEmpreendimentoById, isLoading: isLoadingEmpreendimentos } = useEmpreendimentoData();

  const empreendimento = useMemo(
    () => getEmpreendimentoById(property.empreendimento_id || ''),
    [property.empreendimento_id, getEmpreendimentoById]
  );

  // Only compute flow when empreendimento data has loaded (if an empreendimento is selected)
  const isWaitingForEmpreendimento = !!property.empreendimento_id && isLoadingEmpreendimentos;

  // Meses que o fluxo precisa ter para receber as parcelas de entrada já lançadas.
  // Começa pelo que veio salvo e só cresce, quando uma série ou parcela cai além do fim.
  const [mesesFluxo, setMesesFluxo] = useState(() => state.manualFlow?.flow?.length ?? 0);

  const flowResult = useMemo(
    () => generateIncomeBasedProSolutoFlow(summary, simulation_params, totalIncome, property, empreendimento, mesesFluxo),
    [summary, simulation_params, totalIncome, property, empreendimento, mesesFluxo]
  );

  const { flow: originalFlow, monthlyIncomeCeiling, commitmentPercentage } = flowResult;

  const {
    isManualMode,
    setIsManualMode,
    updateRow,
    limparParcela,
    limparTodas,
    lancarParcela,
    lancarSerie,
    redistributeBalance,
    syncEncargosAutomaticos,
    balanceSummary,
    hasUnsavedChanges,
    getDisplayFlow,
  } = useManualFlowEditor({
    originalFlow,
    proSolutoReal: summary.proSolutoReal,
    monthlyIncomeCeiling,
    totalFamilyIncome: totalIncome,
    initialManualState: state.manualFlow,
  });

  // O parcelamento da entrada é sempre manual: não existe mais distribuição
  // automática do pró-soluto. O editor assume o fluxo já com a taxa de obra e a
  // prestação calculadas, e a coluna Entrada zerada para o corretor preencher.
  //
  // Só ativa depois que os dados do empreendimento chegam: sem eles a evolução da
  // obra é lida como 0% e a taxa de obra sairia zerada — e o editor congelaria
  // essa cópia vazia, já que só copia o fluxo enquanto está vazio.
  useEffect(() => {
    if (isWaitingForEmpreendimento) return;
    if (!isManualMode) setIsManualMode(true);
  }, [isWaitingForEmpreendimento, isManualMode, setIsManualMode]);

  // Se o cronograma de obra mudar (troca de empreendimento numa etapa anterior),
  // reaplica taxa de obra e prestação sobre o fluxo, preservando a Entrada digitada.
  useEffect(() => {
    if (isWaitingForEmpreendimento || !isManualMode) return;
    syncEncargosAutomaticos(originalFlow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalFlow]);

  // Série ou parcela que cai além do fim do fluxo: estende o fluxo e só então aplica.
  // O efeito vem depois do que ressincroniza os encargos, então quando `aplicar` roda
  // as linhas novas já existem.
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

  const { toast } = useToast();
  const limiteParcelas = empreendimento?.maxParcelasEntrada ?? LIMITE_PADRAO_PARCELAS_ENTRADA;
  // Sobe a cada lançamento recusado: a célula remonta com o valor que de fato está no fluxo.
  const [versaoEntrada, setVersaoEntrada] = useState(0);
  // Com o limite cheio, meses sem parcela não recebem campo: só os já lançados são editáveis.
  const limiteAtingido = parcelasDisponiveis(displayFlow, limiteParcelas) === 0;
  // O limite é também o prazo da entrada: um empreendimento de 48 parcelas aceita
  // entrada até o mês 48, mesmo com o fluxo mostrando 60 meses.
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

  // Simulação nova, sem fluxo guardado ao abrir a etapa: a entrada já vem parcelada no
  // máximo do empreendimento, com o saldo dividido igualmente. Simulação salva, duplicada
  // ou reaberta já chega com o fluxo dela e não muda. Roda uma vez só.
  const ehNovaAoAbrir = useRef(simulacaoNova && state.manualFlow == null);
  const serieInicialFeita = useRef(false);
  useEffect(() => {
    if (!ehNovaAoAbrir.current || serieInicialFeita.current) return;
    if (isWaitingForEmpreendimento || !isManualMode || originalFlow.length === 0) return;
    if (contarParcelas(displayFlow) > 0) { serieInicialFeita.current = true; return; }
    const serie = serieInicialMaxima(balanceSummary.remainingBalance, limiteParcelas);
    if (!serie) return;
    serieInicialFeita.current = true;
    estenderEAplicar(serie.quantidade, () => {
      lancarSerie({ valor: serie.valor, mesInicial: 1, quantidade: serie.quantidade });
      if (serie.ultima !== serie.valor) lancarParcela(serie.quantidade, serie.ultima);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isWaitingForEmpreendimento, isManualMode, originalFlow.length, balanceSummary.remainingBalance, limiteParcelas]);

  // Persist manual flow to global context so SummaryStep and PDF can use it
  useEffect(() => {
    if (isManualMode) {
      const resolvedFlow = displayFlow.map((row) => ({
        ...row,
        proSolutoPayment: row.manualProSoluto ?? row.proSolutoPayment,
        constructionFee: row.manualConstructionFee ?? row.constructionFee,
        notes: row.manualNotes ?? row.notes,
      }));

      const sameAsState =
        state.manualFlow?.isManualMode &&
        JSON.stringify(state.manualFlow.flow) === JSON.stringify(resolvedFlow);

      if (!sameAsState) {
        dispatch({ type: 'UPDATE_MANUAL_FLOW', payload: { isManualMode: true, flow: resolvedFlow } });
      }
      return;
    }

    if (state.manualFlow !== null) {
      dispatch({ type: 'UPDATE_MANUAL_FLOW', payload: null });
    }
  }, [isManualMode, displayFlow, dispatch, state.manualFlow]);

  // Persist the auto-calculated flow to context so SummaryStep and PDF use the exact same data
  useEffect(() => {
    dispatch({ type: 'UPDATE_CALCULATED_FLOW', payload: originalFlow });
  }, [originalFlow, dispatch]);


  // "Durante a entrada" não tem mais um prazo configurado para delimitar: o
  // período é o que o corretor realmente lançou, do mês 1 até a última parcela
  // de entrada (resumo.ultimoMes). Sem nenhuma parcela lançada ainda, não há
  // "pior mês" nem média para mostrar.
  const resumo = useMemo(
    () => resumoEntrada(displayFlow, summary.proSolutoReal),
    [displayFlow, summary.proSolutoReal]
  );
  const entryPayments = resumo.ultimoMes !== null
    ? displayFlow.filter((row) => row.month <= resumo.ultimoMes!)
    : [];
  const totals = entryPayments.map((p) => p.total).filter((t) => t > 0);
  const maxTotal = totals.length > 0 ? Math.max(...totals) : 0;
  const avgTotal = totals.length > 0 ? totals.reduce((a, b) => a + b, 0) / totals.length : 0;

  // Income commitment calculation
  const maxCommitment = totalIncome > 0 ? (maxTotal / totalIncome) * 100 : 0;
  const avgCommitment = totalIncome > 0 ? (avgTotal / totalIncome) * 100 : 0;
  const isOverLimit = maxCommitment > commitmentPercentage;

  // Post-construction commitment (only financing installment)
  const postConstructionCommitment = totalIncome > 0 
    ? ((approval_letter.first_installment || 0) / totalIncome) * 100 
    : 0;

  // PDF export validation
  const canExportPdf = !isManualMode || balanceSummary.isBalanced;
  const pdfDisabledReason = isManualMode && !balanceSummary.isBalanced
    ? 'Ajuste o fluxo para que a soma das parcelas seja igual ao valor total do Pró-Soluto para liberar o PDF'
    : '';

  const handleDownloadPdf = async () => {
    if (!canExportPdf) return;

    const flowForPdf = isManualMode
      ? displayFlow.map(row => ({
          ...row,
          proSolutoPayment: row.manualProSoluto ?? row.proSolutoPayment,
          constructionFee: row.manualConstructionFee ?? row.constructionFee,
          notes: row.manualNotes ?? row.notes,
        }))
      : originalFlow;

    const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
    await generatePaymentFlowPdf({
      clients,
      property,
      intermediary,
      summary,
      flow: flowForPdf,
      simulationDate: simulation_params.simulation_start_date,
      amortizationSystem: approval_letter.amortization_system,
      constructionMonths: empreendimento?.constructionMonths || simulation_params.construction_months,
      monthlyIncomeCeiling,
      commitmentPercentage,
      totalFamilyIncome: totalIncome,
      hasResidualBalance: !balanceSummary.isBalanced,
      residualBalance: balanceSummary.remainingBalance,
      hasGuarantor: simulation_params.has_guarantor,
      guarantorName: simulation_params.guarantor_name,
      guarantorEmail: simulation_params.guarantor_email,
      modalidade: simulation_params.modalidade,
      tipoVenda: tipoDaSimulacao(simulation_params),
      pendencias: simulation_params.pendencias_venda,
      pendenciasDetalhe: simulation_params.pendencias_detalhe,
    }, true);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-foreground">
            Cálculos e Fluxo de Pagamento
          </h2>
          <p className="text-muted-foreground mt-1">
            Fluxo baseado em comprometimento de renda
            {empreendimento && ` - ${empreendimento.name}`}
          </p>
        </div>
      </div>

      {/* Income Ceiling Card - Primary Highlight */}
      {!ehDireta && (
      <Card className="border-2 border-accent bg-gradient-to-br from-accent/10 via-accent/5 to-transparent">
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="text-center space-y-2">
              <div className="flex items-center justify-center gap-2">
                <Target className="h-5 w-5 text-accent-foreground" />
                 <p className="text-sm text-muted-foreground uppercase tracking-wider font-medium">
                   Teto Mensal Ideal
                 </p>
              </div>
              <p className="text-4xl font-bold text-primary">
                {formatCurrency(monthlyIncomeCeiling)}
              </p>
              <p className="text-sm text-muted-foreground">
                {commitmentPercentage}% da renda ({simulation_params.has_guarantor ? 'c/ fiador' : 's/ fiador'})
              </p>
            </div>
            
            <div className="text-center space-y-2 border-l border-r border-border px-4">
              <div className="flex items-center justify-center gap-2">
                <DollarSign className="h-5 w-5 text-muted-foreground" />
                <p className="text-sm text-muted-foreground uppercase tracking-wider font-medium">
                  Renda Familiar
                </p>
              </div>
              <p className="text-3xl font-bold">{formatCurrency(totalIncome)}</p>
              <Badge variant={simulation_params.has_guarantor ? 'default' : 'secondary'}>
                {simulation_params.has_guarantor ? 'Com Fiador (35%)' : 'Sem Fiador (30%)'}
              </Badge>
            </div>

            <div className="text-center space-y-2">
              <div className="flex items-center justify-center gap-2">
                <Percent className="h-5 w-5 text-muted-foreground" />
                <p className="text-sm text-muted-foreground uppercase tracking-wider font-medium">
                  Comprometimento
                </p>
              </div>
              <p className="text-3xl font-bold">{commitmentPercentage}%</p>
              <p className="text-sm text-muted-foreground">
                Limite máximo por mês
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
      )}

      {/* Card Principal: Valor Final de Venda */}
      <Card className="border-2 border-primary bg-gradient-to-br from-primary/10 via-primary/5 to-transparent">
        <CardContent className="pt-6">
          <div className="text-center space-y-2">
            <p className="text-sm text-muted-foreground uppercase tracking-wider font-medium">
              Valor Final de Venda
            </p>
            <p className="text-5xl font-bold text-primary">
              {formatCurrency(summary.valorFinalVenda)}
            </p>
            <p className="text-sm text-muted-foreground">
              = Venda - Desconto
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Card Secundário: Pró-Soluto Real */}
      <Card className="border border-accent bg-gradient-to-br from-accent/10 via-accent/5 to-transparent">
        <CardContent className="pt-6">
          <div className="text-center space-y-2">
            <p className="text-sm text-muted-foreground uppercase tracking-wider font-medium">
              {ehDireta ? 'Saldo parcelado com a construtora' : 'Pró-Soluto Real (Saldo a Parcelar)'}
            </p>
            <p className="text-3xl font-bold text-accent-foreground">
              {formatCurrency(summary.proSolutoReal)}
            </p>
            <p className="text-sm text-muted-foreground">
              Entrada + Documentação – Saldo a parcelar no fluxo
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Cards de Resumo - removidos os cards duplicados antigos */}
      {/* 
      */}

      {/* As alertas do modo automático (balão, saldo residual, sucesso) foram
          removidas: dependiam de isManualMode === false, que não acontece mais —
          a distribuição da entrada é sempre manual, sem alternância de modo. */}

      {/* Manual Mode Balance Summary */}
      {isManualMode && (
        <FlowBalanceSummary {...balanceSummary} />
      )}

      {/* Summary cards removed per requirement */}

      {/* Commitment Details */}
      <div className={`grid grid-cols-1 gap-6 ${ehDireta ? '' : 'lg:grid-cols-2'}`}>
        {!ehDireta && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <TrendingUp className="h-5 w-5 text-primary" />
              Comprometimento de Renda
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">Limite configurado</span>
              <span className="font-bold text-lg">
                {formatPercentage(commitmentPercentage)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">Máximo (pior mês)</span>
              <span className={`font-bold text-lg ${isOverLimit ? 'text-destructive' : 'text-foreground'}`}>
                {formatPercentage(maxCommitment)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">Média durante entrada</span>
              <span className="font-bold text-lg">{formatPercentage(avgCommitment)}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-muted-foreground">Após quitação da entrada</span>
              <span className="font-bold text-lg text-success">
                {formatPercentage(postConstructionCommitment)}
              </span>
            </div>
          </CardContent>
        </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calculator className="h-5 w-5 text-primary" />
              Resumo Financeiro
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">Valor de Venda</span>
              <span className="font-bold">{formatCurrency(summary.saleValue)}</span>
            </div>
            {!ehDireta && (
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">(-) Financiamento</span>
              <span className="font-bold text-destructive">
                -{formatCurrency(summary.financedValue)}
              </span>
            </div>
            )}
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">(-) Desconto</span>
              <span className="font-bold text-destructive">
                -{formatCurrency(summary.discount)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">(-) Ato</span>
              <span className="font-bold text-destructive">
                -{formatCurrency(summary.entryAto)}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">(+) Documentação</span>
              <span className="font-bold">{formatCurrency(summary.documentationCost)}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-muted-foreground font-semibold">
                {ehDireta ? '= Saldo parcelado com a construtora' : '= Pró-Soluto Real'}
              </span>
              <span className="font-bold text-lg text-primary">{formatCurrency(summary.proSolutoReal)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Flow Chart (mostra o teto de renda, que não existe na Venda Direta) */}
      {!ehDireta && (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <TrendingUp className="h-5 w-5 text-primary" />
            Evolução do Fluxo Mensal
          </CardTitle>
        </CardHeader>
        <CardContent>
          <FlowChart
            flow={displayFlow}
            monthlyIncomeCeiling={monthlyIncomeCeiling}
            totalFamilyIncome={totalIncome}
          />
          <p className="text-xs text-muted-foreground mt-2">
            Linha vermelha tracejada = teto de {commitmentPercentage}% da renda familiar ({formatCurrency(monthlyIncomeCeiling)})
          </p>
        </CardContent>
      </Card>
      )}

      {/* Payment Flow Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <CardTitle>Fluxo de Pagamento Mês a Mês</CardTitle>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <PenLine className="h-4 w-4" />
              Preenchimento manual
            </div>
          </div>

          <p className="text-sm text-muted-foreground mt-2">
            {ehDireta
              ? '💡 Use os botões abaixo para lançar as parcelas com a construtora, ou digite direto na coluna Entrada. A soma das parcelas deve igualar o saldo parcelado com a construtora.'
              : '💡 Use os botões abaixo para lançar as parcelas de entrada, ou digite direto na coluna Entrada. A soma das parcelas deve igualar o Pró-Soluto Real. Taxa de obra e prestação de financiamento são calculadas automaticamente.'}
          </p>
        </CardHeader>
        <CardContent>
          {isManualMode && (
            <div className="mb-4">
              <BarraParcelasEntrada
                fluxo={displayFlow}
                proSolutoTotal={balanceSummary.totalProSolutoToPay}
                limiteParcelas={limiteParcelas}
                onCriarSerie={(params) => estenderEAplicar(params.mesInicial + params.quantidade - 1, () => lancarSerie(params))}
                onLancarParcela={(mes, valor) => estenderEAplicar(mes, () => lancarParcela(mes, valor))}
                onLimparTodas={limparTodas}
              />
            </div>
          )}
          {/* Real-time balance indicator */}
          {isManualMode && (
            <div className={`mb-4 flex items-center justify-between rounded-lg border-2 px-4 py-3 ${
              balanceSummary.isBalanced 
                ? 'border-success bg-success/5' 
                : 'border-destructive bg-destructive/5'
            }`}>
              <span className="text-sm font-medium">Saldo a Distribuir:</span>
              <span className={`text-lg font-bold font-mono ${
                balanceSummary.isBalanced ? 'text-success' : 'text-destructive'
              }`}>
                {formatCurrency(Math.abs(balanceSummary.remainingBalance))}
                {!balanceSummary.isBalanced && (
                  <span className="text-xs font-normal ml-1">
                    {balanceSummary.remainingBalance > 0 ? '(restante)' : '(excedente)'}
                  </span>
                )}
                {balanceSummary.isBalanced && (
                  <span className="text-xs font-normal ml-1">✓ Equilibrado</span>
                )}
              </span>
            </div>
          )}

          {isWaitingForEmpreendimento ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <RefreshCw className="h-5 w-5 animate-spin mr-2" />
              Carregando dados do empreendimento...
            </div>
          ) : (
          <div className="rounded-md border overflow-hidden">
            <div className="max-h-[500px] overflow-auto">
              <table className="table-flow">
                <thead className="sticky top-0 z-50 shadow-sm" style={{ backgroundColor: '#034D98' }}>
                  <tr>
                     <th className="w-16 text-center text-white font-bold border-b-2 border-white/20">Mês</th>
                     <th className="w-28 text-center text-white font-bold border-b-2 border-white/20">Data</th>
                     <th className="text-center text-white font-bold border-b-2 border-white/20">Entrada</th>
                     {!ehDireta && (
                       <th className="text-center text-white font-bold border-b-2 border-white/20">Taxa de Obra Estimada</th>
                     )}
                     <th className="text-right text-white font-bold border-b-2 border-white/20">{ehDireta ? 'Total' : 'Total Comprometido'}</th>
                     <th className="text-center text-white font-bold border-b-2 border-white/20">Obs.</th>
                    {!ehDireta && (
                      <th className="text-right text-white font-bold border-b-2 border-white/20">Comprometimento</th>
                    )}
                    
                    {isManualMode && (
                      <th className="w-16 text-center text-white font-bold border-b-2 border-white/20">Ações</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let lastYear = '';

                    const visibleRows = linhasVisiveis(displayFlow, isManualMode);

                    const elements: React.ReactNode[] = [];

                    visibleRows.forEach((row) => {
                      const dateObj = new Date(row.date + 'T12:00:00');
                      const yearStr = dateObj.getFullYear().toString();

                      // Year badge
                      if (yearStr !== lastYear) {
                        lastYear = yearStr;
                         elements.push(
                           <tr key={`year-${yearStr}`}>
                             <td className="py-1 px-2">
                               <span className="inline-block px-3 py-1 rounded text-white font-bold text-sm" style={{ backgroundColor: '#034D98' }}>{yearStr}</span>
                             </td>
                             <td></td><td></td><td></td><td></td>
                             {!ehDireta && (<><td></td><td></td></>)}
                             {isManualMode && <td></td>}
                           </tr>
                         );
                      }

                      // Fora do modo manual, os campos manuais já vêm undefined (getDisplayFlow
                      // limpa), então entradaDoMes/taxaObraDoMes caem sozinhas no valor calculado
                      // — não precisa checar isManualMode aqui como nas linhas 520-527 antigas.
                      const proSolutoValue = entradaDoMes(row);
                      const displayProSoluto = proSolutoValue;
                      // Nos meses de financiamento a prestação ocupa a coluna Taxa de Obra;
                      // o pró-soluto do mês continua sendo exibido na coluna Entrada.
                      const displayTaxaObra = taxaObraDoMes(row);
                      const totalValue = displayProSoluto + displayTaxaObra;
                      const rowCommitment = totalIncome > 0 ? (totalValue / totalIncome) * 100 : 0;
                      const isOverCeiling = rowCommitment > commitmentPercentage;
                      // Sinaliza em vermelho sempre que o mês estoura o teto de renda,
                      // independente do modo (automático ou manual)
                      const showRed = !ehDireta && (isOverCeiling || row.isConstructionFeeOverLimit);

                      // Obs text - use row.notes from calculation as fallback
                      let obsText = '';
                      if (row.isFinancingInstallmentMonth) {
                        obsText = 'Prestação de financiamento';
                      } else if (row.notes) {
                        obsText = row.notes;
                      }

                      elements.push(
                        <tr
                          key={row.month}
                          className={`h-12 ${
                            row.isFinancingInstallmentMonth
                              ? `border-l-2 border-blue-400 ${showRed ? 'text-destructive font-medium' : ''}`
                              : showRed
                              ? 'bg-destructive/20 text-destructive'
                              : ''
                          }`}
                          style={row.isFinancingInstallmentMonth ? { backgroundColor: '#DBEAFE' } : undefined}
                        >
                          <td className="font-mono text-center">{row.month}</td>
                          <td className="font-mono text-sm text-center">
                            {formatDateFull(row.date)}
                          </td>
                           <td className="text-center">
                            {isManualMode && semVagaNoMes(row.month) && proSolutoValue <= 0 ? (
                              <span className="font-mono text-muted-foreground">—</span>
                            ) : isManualMode ? (
                              <CurrencyInput
                                key={`${row.month}-${versaoEntrada}`}
                                value={Math.round(proSolutoValue * 100) / 100}
                                onChange={(val) => lancarNaCelula(row.month, Math.round(val * 100) / 100)}
                                className="w-full h-8 text-sm"
                                maxDigits={8}
                              />
                            ) : (
                              <span className="font-mono">
                                {displayProSoluto > 0 ? formatCurrency(Math.round(displayProSoluto * 100) / 100) : '—'}
                              </span>
                            )}
                          </td>
                          {!ehDireta && (
                          <td className="text-center">
                            <span className="font-mono">
                              {displayTaxaObra > 0 ? formatCurrency(Math.round(displayTaxaObra * 100) / 100) : '—'}
                            </span>
                          </td>
                          )}
                          <td className="text-right font-mono font-bold">
                            {formatCurrency(Math.round(totalValue * 100) / 100)}
                          </td>
                          <td className="text-center text-xs text-muted-foreground">
                            {obsText || '—'}
                          </td>
                          {!ehDireta && (
                          <td className="text-right font-mono">
                            <Badge
                              variant={isOverCeiling ? 'destructive' : 'outline'}
                              className="text-xs"
                            >
                              {formatPercentage(rowCommitment, 1)}
                            </Badge>
                          </td>
                          )}
                          {isManualMode && (
                            <td className="text-center">
                              <div className="flex items-center justify-center gap-1">
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:text-primary hover:bg-primary/10"
                                        onClick={() => {
                                          const atual = entradaDoMes(displayFlow.find((r) => r.month === row.month)!);
                                          const novo = Math.round((atual + balanceSummary.remainingBalance) * 100) / 100;
                                          if (lancamentoExcedeLimite(displayFlow, row.month, novo, limiteParcelas)) return recusarLancamento();
                                          redistributeBalance(row.month);
                                        }}
                                        disabled={balanceSummary.isBalanced || (semVagaNoMes(row.month) && proSolutoValue <= 0)}
                                      >
                                        <RefreshCw className="h-4 w-4" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side="left">
                                      <p>Redistribuir saldo restante aqui</p>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      {/* Limpa a Entrada do mês, não remove a linha: a taxa
                                          de obra daquele mês continua devida. */}
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                        onClick={() => limparParcela(row.month)}
                                        disabled={proSolutoValue <= 0}
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side="left">
                                      <p>Limpar a parcela de entrada deste mês</p>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    });


                    return elements;
                  })()}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {/* Legend */}
          <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="inline-block w-3 h-3 rounded border border-blue-400" style={{ backgroundColor: '#DBEAFE' }} />
              Prestação de financiamento
            </span>
          </div>

          {/* Footnote */}
          <p className="text-xs text-muted-foreground mt-4 italic">
            A Taxa de Obra é um valor estimado baseado na evolução física da obra e na liberação de recursos pelo banco, 
            podendo sofrer variações conforme o índice de correção (TR/IPCA) e o ritmo da construção. 
            Um buffer de segurança de 5% é aplicado sobre a estimativa.
          </p>

          {/* Legend removed per requirement */}
        </CardContent>
      </Card>

    </div>
  );
}
