import { useMemo } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { Calendar, DollarSign, FileText, UserCheck, AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { formatCurrency } from '@/lib/calculations';

const MAX_DISCOUNT = 60000;
const MAX_DISCOUNT_DIGITS = 99999999; // 8 digits

export function SimulationStep() {
  const { state, dispatch } = useProposal();
  const { simulation_params, property, approval_letter } = state.proposal;

  // Valores das etapas anteriores
  const saleValue = property.sale_value || 0;
  const appraisalValue = property.appraisal_value || 0;
  const financedValue = approval_letter.financed_value || 0;
  const subsidy = approval_letter.subsidy || 0;
  const fgts = approval_letter.fgts || 0;

  // Validation warnings
  const discountWarning = simulation_params.discount > MAX_DISCOUNT;
  const atoWarning = simulation_params.entry_ato > saleValue && saleValue > 0;

  // Cálculos em tempo real com fórmula CORRIGIDA
  const calculations = useMemo(() => {
    const documentationCost = simulation_params.has_documentation 
      ? appraisalValue * 0.05 
      : 0;
    
    // Valor Final de Venda = Venda - Desconto
    const valorFinalVenda = Math.max(0, saleValue - simulation_params.discount);
    
    // Pró-Soluto Real = Max(0, Venda - Financiamento - Subsídio - FGTS - Desconto - Ato) + Documentação
    const entryAto = simulation_params.entry_ato || 0;
    const subtotal = saleValue - financedValue - subsidy - fgts - simulation_params.discount - entryAto;
    const proSolutoReal = Math.max(0, subtotal) + documentationCost;
    const isNegativeProSoluto = subtotal < 0;

    return {
      documentationCost,
      valorFinalVenda,
      proSolutoReal,
      entryAto,
      isNegativeProSoluto,
    };
  }, [saleValue, appraisalValue, financedValue, subsidy, fgts, simulation_params.has_documentation, simulation_params.discount, simulation_params.entry_ato]);

  const updateParams = (updates: Partial<typeof simulation_params>) => {
    // Clamp discount
    if ('discount' in updates && (updates.discount ?? 0) > MAX_DISCOUNT) {
      updates.discount = MAX_DISCOUNT;
    }
    // Clamp ato to sale value
    if ('entry_ato' in updates && saleValue > 0 && (updates.entry_ato ?? 0) > saleValue) {
      updates.entry_ato = saleValue;
    }
    dispatch({
      type: 'UPDATE_SIMULATION_PARAMS',
      payload: { ...simulation_params, ...updates },
    });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">Parâmetros da Simulação</h2>
        <p className="text-muted-foreground mt-1">
          Configure os valores de fechamento e prazos
        </p>
      </div>

      {/* Condição Financeira */}
      <Card className="border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <DollarSign className="h-5 w-5 text-primary" />
            Condição Financeira
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Coluna 1 - Valores das etapas anteriores */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Valor de Venda</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(saleValue)}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Valor de Avaliação</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(appraisalValue)}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Financiamento</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(financedValue)}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Subsídio</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(subsidy)}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">FGTS</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(fgts)}
                </div>
              </div>
            </div>

            {/* Coluna 2 - Campos editáveis */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Documentação?
                </Label>
                <Select
                  value={simulation_params.has_documentation ? 'sim' : 'nao'}
                  onValueChange={(value) => updateParams({ has_documentation: value === 'sim' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sim">Sim</SelectItem>
                    <SelectItem value="nao">Não</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Desconto</Label>
                <CurrencyInput
                  value={simulation_params.discount}
                  maxDigits={8}
                  onChange={(value) => updateParams({ discount: value })}
                  placeholder="0,00"
                />
                {discountWarning && (
                  <p className="text-xs text-destructive flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    O desconto máximo permitido é {formatCurrency(MAX_DISCOUNT)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Ato <span className="text-destructive">*</span></Label>
                <CurrencyInput
                  value={simulation_params.entry_ato || 0}
                  onChange={(value) => updateParams({ entry_ato: value })}
                  placeholder="0,00"
                />
                <p className="text-xs text-muted-foreground">
                  Valor pago na assinatura do contrato
                </p>
                {atoWarning && (
                  <p className="text-xs text-destructive flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    O Ato não pode ultrapassar o Valor de Venda ({formatCurrency(saleValue)})
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Registro de Imóveis</Label>
                <CurrencyInput
                  value={simulation_params.registro_imoveis || 0}
                  onChange={(value) => updateParams({ registro_imoveis: value })}
                  placeholder="0,00"
                />
                <p className="text-xs text-muted-foreground">
                  Valor do registro (soma ao valor distribuível no MCMV)
                </p>
              </div>

              <div className="space-y-2">
                <Label className="flex items-center gap-2">
                  <UserCheck className="h-4 w-4" />
                  Possui Fiador?
                </Label>
                <Select
                  value={simulation_params.has_guarantor ? 'sim' : 'nao'}
                  onValueChange={(value) => updateParams({ 
                    has_guarantor: value === 'sim',
                    ...(value === 'nao' ? { guarantor_name: '', guarantor_email: '' } : {})
                  })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sim">Sim</SelectItem>
                    <SelectItem value="nao">Não</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {simulation_params.has_guarantor && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="guarantor-name">Nome do Fiador</Label>
                    <Input
                      id="guarantor-name"
                      value={simulation_params.guarantor_name || ''}
                      onChange={(e) => updateParams({ guarantor_name: e.target.value })}
                      placeholder="Nome completo do fiador"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="guarantor-email">E-mail do Fiador</Label>
                    <Input
                      id="guarantor-email"
                      type="email"
                      value={simulation_params.guarantor_email || ''}
                      onChange={(e) => updateParams({ guarantor_email: e.target.value })}
                      placeholder="email@exemplo.com"
                    />
                  </div>
                </>
              )}

              <div className="space-y-2">
                <Label>Modalidade de Venda <span className="text-destructive">*</span></Label>
                <Select
                  value={simulation_params.modalidade || ''}
                  onValueChange={(value) => updateParams({ modalidade: value as 'MCMV' | 'SBPE' | 'Venda Direta' })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a modalidade" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MCMV">MCMV</SelectItem>
                    <SelectItem value="SBPE">SBPE</SelectItem>
                    <SelectItem value="Venda Direta">Venda Direta</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Coluna 3 - Resultados calculados */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Ato</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(calculations.entryAto)}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Documentação (5%)</Label>
                <div className="p-3 bg-muted/50 rounded-lg font-mono text-lg">
                  {formatCurrency(calculations.documentationCost)}
                </div>
              </div>

              {/* Cards lado a lado para Valor Final e Pró-Soluto */}
              <div className="grid grid-cols-2 gap-3 mt-4">
                {/* Valor Final de Venda */}
                <div className="space-y-2">
                  <Label className="text-primary font-semibold text-sm">Valor Final de Venda</Label>
                  <div className="p-3 bg-primary text-primary-foreground rounded-xl font-mono text-lg font-bold text-center shadow-lg">
                    {formatCurrency(calculations.valorFinalVenda)}
                  </div>
                  <p className="text-xs text-muted-foreground text-center">
                    Venda - Desconto
              </p>
              </div>

                
                {/* Pró-Soluto Real */}
                <div className="space-y-2">
                  <Label className="text-primary font-semibold text-sm">Pró-Soluto Real</Label>
                  <div className="p-3 bg-primary text-primary-foreground rounded-xl font-mono text-lg font-bold text-center shadow-lg">
                    {formatCurrency(calculations.proSolutoReal)}
                  </div>
                  <p className="text-xs text-muted-foreground text-center">
                    Entrada + Documentação – Saldo a parcelar no fluxo
                  </p>
                </div>
              </div>
            </div>
          </div>

          {calculations.isNegativeProSoluto && (
            <Alert variant="destructive" className="mt-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                O Pró-Soluto Real resultou em valor negativo. Reduza o Desconto ou o valor do Ato para gerar um fluxo válido.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Prazos */}
      <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calendar className="h-5 w-5 text-primary" />
              Prazos
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Data do Vencimento da Parcela <span className="text-destructive">*</span></Label>
              <Select
                value={String(simulation_params.payment_day || 15)}
                onValueChange={(value) => updateParams({ payment_day: parseInt(value) })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o dia" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">Dia 10</SelectItem>
                  <SelectItem value="15">Dia 15</SelectItem>
                  <SelectItem value="20">Dia 20</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Dia de vencimento das parcelas no fluxo de pagamento
              </p>
            </div>
            <div className="space-y-2">
              <Label>Data de Início da Simulação</Label>
              <Input
                type="date"
                value={simulation_params.simulation_start_date}
                readOnly
                disabled
                className="bg-muted cursor-not-allowed"
              />
              <p className="text-xs text-muted-foreground">
                Data atual do sistema (somente leitura)
              </p>
            </div>
            <div className="space-y-2">
              <Label>Prazo de parcelas Pró-soluto (meses) - Máx 72</Label>
              <div className="flex items-center gap-4">
                <Slider
                  value={[Math.min(simulation_params.entry_term_months, 72)]}
                  onValueChange={([val]) => updateParams({ entry_term_months: val })}
                  min={12}
                  max={72}
                  step={1}
                  className="flex-1"
                />
                <span className="w-12 text-center font-mono">
                  {simulation_params.entry_term_months}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

    </div>
  );
}
