import { useState, useMemo, useEffect } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { CurrencyInput } from '@/components/ui/currency-input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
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
  Wand2,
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
import { generatePaymentFlowPdf } from '@/lib/pdfGenerator';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { useManualFlowEditor, type ManualFlowRow } from '@/hooks/useManualFlowEditor';
import { ManualModeConfirmDialog } from './ManualModeConfirmDialog';
import { FlowBalanceSummary } from './FlowBalanceSummary';
import { FlowChart } from './FlowChart';

export function CalculationsStep() {
  const { state, dispatch } = useProposal();
  const { clients, approval_letter, simulation_params, property, intermediary } = state.proposal;

  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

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

  const flowResult = useMemo(
    () => generateIncomeBasedProSolutoFlow(summary, simulation_params, totalIncome, property, empreendimento),
    [summary, simulation_params, totalIncome, property, empreendimento]
  );

  const { 
    flow: originalFlow, 
    residualBalance, 
    hasResidualBalance, 
    monthlyIncomeCeiling,
    commitmentPercentage,
    monthsToPayOff,
    totalPaid,
    balloonPayments,
    hasBalloonPayments,
  } = flowResult;

  const {
    isManualMode,
    setIsManualMode,
    updateRow,
    deleteRow,
    addRow,
    redistributeBalance,
    resetToAutomatic,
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

  const displayFlow = getDisplayFlow();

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


  const entryPayments = displayFlow.slice(0, simulation_params.entry_term_months);
  const totals = entryPayments.map((p) => p.total).filter((t) => t > 0);
  const minTotal = totals.length > 0 ? Math.min(...totals) : 0;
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

  const handleDownloadPdf = () => {
    if (!canExportPdf) return;
    
    const flowForPdf = isManualMode 
      ? displayFlow.map(row => ({
          ...row,
          proSolutoPayment: row.manualProSoluto ?? row.proSolutoPayment,
          constructionFee: row.manualConstructionFee ?? row.constructionFee,
          notes: row.manualNotes ?? row.notes,
        }))
      : originalFlow;

    generatePaymentFlowPdf({
      clients,
      property,
      intermediary,
      summary,
      flow: flowForPdf,
      simulationDate: simulation_params.simulation_start_date,
      constructionMonths: empreendimento?.constructionMonths || simulation_params.construction_months,
      entryTermMonths: simulation_params.entry_term_months,
      monthlyIncomeCeiling,
      commitmentPercentage,
      totalFamilyIncome: totalIncome,
      hasResidualBalance: isManualMode ? !balanceSummary.isBalanced : hasResidualBalance,
      residualBalance: isManualMode ? balanceSummary.remainingBalance : residualBalance,
      hasGuarantor: simulation_params.has_guarantor,
      guarantorName: simulation_params.guarantor_name,
      guarantorEmail: simulation_params.guarantor_email,
      modalidade: simulation_params.modalidade,
    });
  };

  const handleModeChange = (value: string) => {
    if (value === 'automatic' && isManualMode && hasUnsavedChanges) {
      setShowConfirmDialog(true);
    } else if (value === 'manual') {
      setIsManualMode(true);
    } else if (value === 'automatic') {
      setIsManualMode(false);
    }
  };

  const handleConfirmReset = () => {
    resetToAutomatic();
    setShowConfirmDialog(false);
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
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <div>
                <Button 
                  onClick={handleDownloadPdf} 
                  className="gap-2"
                  disabled={!canExportPdf}
                >
                  <FileDown className="h-4 w-4" />
                  Baixar Fluxo em PDF
                  {!canExportPdf && <Lock className="h-3 w-3 ml-1" />}
                </Button>
              </div>
            </TooltipTrigger>
            {!canExportPdf && (
              <TooltipContent side="bottom" className="max-w-xs">
                <p>{pdfDisabledReason}</p>
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>
      </div>

      {/* Income Ceiling Card - Primary Highlight */}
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
              Pró-Soluto Real (Saldo a Parcelar)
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

      {/* Balloon Payments Alert */}
      {!isManualMode && hasBalloonPayments && (
        <Alert className="border-2 border-warning bg-warning/5">
          <AlertTriangle className="h-5 w-5 text-warning" />
          <AlertTitle className="text-lg font-semibold text-warning">
            Saldo residual detectado. Adicionando parcelas intermediárias para equilibrar o fluxo mensal.
          </AlertTitle>
          <AlertDescription className="mt-2">
            <p className="mb-2">
              O prazo e a renda informados não permitem quitar o Pró-Soluto apenas com parcelas regulares.
              Foram adicionadas <strong>{balloonPayments.length} parcela(s) intermediária(s)</strong> (balões) 
              para manter as mensais dentro da margem de {commitmentPercentage}%.
            </p>
            <div className="mt-2 space-y-1">
              {balloonPayments.map((b, i) => (
                <p key={i} className="text-sm font-mono">
                  • Mês {b.month}: {formatCurrency(b.amount)} ({b.label})
                </p>
              ))}
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Residual Balance Alert (only in automatic mode) */}
      {!isManualMode && hasResidualBalance && (
        <Alert variant="destructive" className="border-2">
          <AlertTriangle className="h-5 w-5" />
          <AlertTitle className="text-lg font-semibold">Saldo Residual Detectado</AlertTitle>
          <AlertDescription className="mt-2">
            <p className="mb-2">
              Renda insuficiente para o prazo selecionado. Após {simulation_params.entry_term_months} meses, 
              ainda restará um saldo de <strong>{formatCurrency(residualBalance)}</strong>.
            </p>
            <p className="text-sm">
              Sugestão: Aumente o prazo da entrada, reduza o valor do imóvel, ou busque 
              um fiador para aumentar o teto de comprometimento para 35%.
            </p>
          </AlertDescription>
        </Alert>
      )}

      {/* Success Alert (only in automatic mode) */}
      {!isManualMode && !hasResidualBalance && (
        <Alert className="border-success bg-success/5">
          <CheckCircle className="h-4 w-4 text-success" />
          <AlertTitle className="text-success">Comprometimento de Renda Adequado</AlertTitle>
          <AlertDescription>
            O Pró-Soluto será quitado em aproximadamente {monthsToPayOff} meses, 
            respeitando o limite de {commitmentPercentage}% da renda familiar.
          </AlertDescription>
        </Alert>
      )}

      {/* Manual Mode Balance Summary */}
      {isManualMode && (
        <FlowBalanceSummary {...balanceSummary} />
      )}

      {/* Summary cards removed per requirement */}

      {/* Commitment Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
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
            <div className="flex items-center justify-between py-2 border-b">
              <span className="text-muted-foreground">(-) Financiamento</span>
              <span className="font-bold text-destructive">
                -{formatCurrency(summary.financedValue)}
              </span>
            </div>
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
              <span className="text-muted-foreground font-semibold">= Pró-Soluto Real</span>
              <span className="font-bold text-lg text-primary">{formatCurrency(summary.proSolutoReal)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Flow Chart */}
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
            entryTermMonths={simulation_params.entry_term_months}
            monthlyIncomeCeiling={monthlyIncomeCeiling}
            totalFamilyIncome={totalIncome}
          />
          <p className="text-xs text-muted-foreground mt-2">
            Linha vermelha tracejada = teto de {commitmentPercentage}% da renda familiar ({formatCurrency(monthlyIncomeCeiling)})
          </p>
        </CardContent>
      </Card>

      {/* Payment Flow Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <CardTitle>Fluxo de Pagamento Mês a Mês</CardTitle>
            
            {/* Mode Toggle */}
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">Modo:</span>
              <ToggleGroup 
                type="single" 
                value={isManualMode ? 'manual' : 'automatic'}
                onValueChange={handleModeChange}
                className="border rounded-lg p-1"
              >
                <ToggleGroupItem 
                  value="automatic" 
                  className="gap-2 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                >
                  <Wand2 className="h-4 w-4" />
                  Automático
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
          
          {isManualMode && (
            <p className="text-sm text-muted-foreground mt-2">
              💡 Edite as colunas Parcelas de Pró-Soluto e Observação. O total de parcelas deve igualar o Pró-Soluto Real.
            </p>
          )}
        </CardHeader>
        <CardContent>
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
                     <th className="text-center text-white font-bold border-b-2 border-white/20">Previsão de Tx de Obra</th>
                     <th className="text-right text-white font-bold border-b-2 border-white/20">Total Comprometido</th>
                     <th className="text-center text-white font-bold border-b-2 border-white/20">Obs.</th>
                    <th className="text-right text-white font-bold border-b-2 border-white/20">Comprometimento</th>
                    
                    {isManualMode && (
                      <th className="w-16 text-center text-white font-bold border-b-2 border-white/20">Ações</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let lastYear = '';
                    const yearTotals: Record<string, { proSoluto: number; taxaObra: number; total: number }> = {};
                    let grandProSoluto = 0;
                    let grandTaxaObra = 0;
                    let grandTotal = 0;

                    // Pre-compute year totals and filter empty rows
                    const visibleRows = displayFlow.filter((row) => {
                      const proSolutoValue = isManualMode ? (row.manualProSoluto ?? row.proSolutoPayment) : row.proSolutoPayment;
                      const constructionFeeValue = isManualMode ? (row.manualConstructionFee ?? row.constructionFee) : row.constructionFee;
                      const financingInstallmentValue = row.financingInstallment ?? 0;
                      return proSolutoValue > 0 || constructionFeeValue > 0 || financingInstallmentValue > 0;
                    });

                    visibleRows.forEach((row) => {
                      const dateObj = new Date(row.date + 'T12:00:00');
                      const yearStr = dateObj.getFullYear().toString();
                      if (!yearTotals[yearStr]) yearTotals[yearStr] = { proSoluto: 0, taxaObra: 0, total: 0 };
                      const proSolutoValue = isManualMode ? (row.manualProSoluto ?? row.proSolutoPayment) : row.proSolutoPayment;
                      const constructionFeeValue = isManualMode ? (row.manualConstructionFee ?? row.constructionFee) : row.constructionFee;
                      const financingInstallmentValue = row.financingInstallment ?? 0;

                      const displayProSoluto = row.isFinancingInstallmentMonth ? financingInstallmentValue : proSolutoValue;
                      const displayTaxaObra = row.isFinancingInstallmentMonth ? 0 : constructionFeeValue;
                      const totalValue = displayProSoluto + displayTaxaObra;

                      yearTotals[yearStr].proSoluto += displayProSoluto;
                      yearTotals[yearStr].taxaObra += displayTaxaObra;
                      yearTotals[yearStr].total += totalValue;
                      grandProSoluto += displayProSoluto;
                      grandTaxaObra += displayTaxaObra;
                      grandTotal += totalValue;
                    });

                    const elements: React.ReactNode[] = [];

                    visibleRows.forEach((row) => {
                      const dateObj = new Date(row.date + 'T12:00:00');
                      const yearStr = dateObj.getFullYear().toString();

                      // Year badge
                      if (yearStr !== lastYear) {
                        // Subtotal for previous year
                        if (lastYear && yearTotals[lastYear]) {
                          elements.push(
                            <tr key={`subtotal-${lastYear}`} style={{ backgroundColor: '#034D98' }}>
                              <td className="text-white font-bold text-center"></td>
                              <td className="text-white font-bold text-center"></td>
                              <td className="text-white font-bold text-center"></td>
                              <td className="text-white font-bold text-center"></td>
                              <td className="text-right text-white font-bold font-mono">Total {formatCurrency(yearTotals[lastYear].total)}</td>
                              <td className="text-white font-bold text-center"></td>
                              <td className="text-white font-bold text-center"></td>
                              {isManualMode && <td></td>}
                            </tr>
                          );
                        }
                        lastYear = yearStr;
                         elements.push(
                           <tr key={`year-${yearStr}`}>
                             <td className="py-1 px-2">
                               <span className="inline-block px-3 py-1 rounded text-white font-bold text-sm" style={{ backgroundColor: '#034D98' }}>{yearStr}</span>
                             </td>
                             <td></td><td></td><td></td><td></td><td></td><td></td>
                             {isManualMode && <td></td>}
                           </tr>
                         );
                      }

                      const proSolutoValue = isManualMode ? (row.manualProSoluto ?? row.proSolutoPayment) : row.proSolutoPayment;
                      const constructionFeeValue = isManualMode ? (row.manualConstructionFee ?? row.constructionFee) : row.constructionFee;
                      const financingInstallmentValue = row.financingInstallment ?? 0;

                      const displayProSoluto = row.isFinancingInstallmentMonth ? financingInstallmentValue : proSolutoValue;
                      const displayTaxaObra = row.isFinancingInstallmentMonth ? 0 : constructionFeeValue;
                      const totalValue = displayProSoluto + displayTaxaObra;
                      const rowCommitment = totalIncome > 0 ? (totalValue / totalIncome) * 100 : 0;
                      const isOverCeiling = rowCommitment > commitmentPercentage;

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
                              ? 'border-l-2 border-blue-400'
                              : row.isConstructionFeeOverLimit
                              ? 'bg-destructive/20 text-destructive'
                              : isOverCeiling && isManualMode
                              ? 'bg-warning/20'
                              : ''
                          }`}
                          style={row.isFinancingInstallmentMonth ? { backgroundColor: '#DBEAFE' } : undefined}
                        >
                          <td className="font-mono text-center">{row.month}</td>
                          <td className="font-mono text-sm text-center">
                            {formatDateFull(row.date)}
                          </td>
                           <td className="text-center">
                            {isManualMode && !row.isFinancingInstallmentMonth ? (
                              <CurrencyInput
                                value={Math.round(proSolutoValue * 100) / 100}
                                onChange={(val) => updateRow(row.month, 'proSoluto', Math.round(val * 100) / 100)}
                                className="w-full h-8 text-sm"
                                maxDigits={8}
                              />
                            ) : (
                              <span className="font-mono">
                                {displayProSoluto > 0 ? formatCurrency(Math.round(displayProSoluto * 100) / 100) : '—'}
                              </span>
                            )}
                          </td>
                          <td className="text-center">
                            <span className="font-mono">
                              {displayTaxaObra > 0 ? formatCurrency(Math.round(displayTaxaObra * 100) / 100) : '—'}
                            </span>
                          </td>
                          <td className="text-right font-mono font-bold">
                            {formatCurrency(Math.round(totalValue * 100) / 100)}
                          </td>
                          <td className="text-center text-xs text-muted-foreground">
                            {obsText || '—'}
                          </td>
                          <td className="text-right font-mono">
                            <Badge 
                              variant={isOverCeiling && !row.isHighEvolutionPhase ? 'destructive' : 'outline'}
                              className="text-xs"
                            >
                              {formatPercentage(rowCommitment, 1)}
                            </Badge>
                          </td>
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
                                        onClick={() => redistributeBalance(row.month)}
                                        disabled={balanceSummary.isBalanced}
                                      >
                                        <RefreshCw className="h-4 w-4" />
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent side="left">
                                      <p>Redistribuir saldo restante aqui</p>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                  onClick={() => deleteRow(row.month)}
                                  disabled={displayFlow.length <= 1}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    });

                    // Last year subtotal
                    if (lastYear && yearTotals[lastYear]) {
                      elements.push(
                        <tr key={`subtotal-${lastYear}`} style={{ backgroundColor: '#034D98' }}>
                          <td className="text-white font-bold text-center"></td>
                          <td className="text-white font-bold text-center"></td>
                          <td className="text-white font-bold text-center"></td>
                          <td className="text-white font-bold text-center"></td>
                          <td className="text-right text-white font-bold font-mono">Total {formatCurrency(yearTotals[lastYear].total)}</td>
                          <td className="text-white font-bold text-center"></td>
                          <td className="text-white font-bold text-center"></td>
                          {isManualMode && <td></td>}
                        </tr>
                      );
                    }

                    // Grand total
                    elements.push(
                      <tr key="grand-total" style={{ backgroundColor: '#034D98' }}>
                        <td className="text-white font-bold text-center">Total Geral</td>
                        <td className="text-white font-bold text-center"></td>
                        <td className="text-center text-white font-bold font-mono">{formatCurrency(grandProSoluto)}</td>
                        <td className="text-center text-white font-bold font-mono">{formatCurrency(grandTaxaObra)}</td>
                        <td className="text-right text-white font-bold font-mono">{formatCurrency(grandTotal)}</td>
                        <td className="text-white font-bold text-center"></td>
                        <td className="text-white font-bold text-center"></td>
                        {isManualMode && <td></td>}
                      </tr>
                    );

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

      {/* Confirmation Dialog */}
      <ManualModeConfirmDialog
        open={showConfirmDialog}
        onOpenChange={setShowConfirmDialog}
        onConfirm={handleConfirmReset}
      />
    </div>
  );
}
