import { useEffect, useMemo, useRef } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Input } from '@/components/ui/input';
import { Calendar, DollarSign, FileText, UserCheck, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/calculations';
import { calcularProSoluto } from '@/lib/proSolutoCalculations';
import { atoMinimoDireta, tipoDaSimulacao } from '@/lib/tiposDeVenda';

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

  // Venda Direta: sem financiamento, subsídio, FGTS nem fiador, e com ato mínimo de 40%.
  const ehDireta = tipoDaSimulacao(simulation_params) === 'direta';
  const atoMinimo = ehDireta ? atoMinimoDireta(saleValue, simulation_params.discount || 0) : 0;

  // Validation warnings
  const discountWarning = simulation_params.discount > MAX_DISCOUNT;

  // O Ato não passa do total a pagar na entrada (saldo mais documentação)
  const totalAPagarCom = (params: typeof simulation_params) =>
    calcularProSoluto({
      saleValue,
      appraisalValue,
      financedValue,
      subsidy,
      fgts,
      discount: params.discount || 0,
      entryAto: 0,
      hasDocumentation: !!params.has_documentation,
    }).totalAPagar;
  const limiteDoAto = totalAPagarCom(simulation_params);

  // Cálculos em tempo real: mesma regra usada no resumo e no PDF
  const calculations = useMemo(() => {
    const entrada = calcularProSoluto({
      saleValue,
      appraisalValue,
      financedValue,
      subsidy,
      fgts,
      discount: simulation_params.discount || 0,
      entryAto: simulation_params.entry_ato || 0,
      hasDocumentation: !!simulation_params.has_documentation,
    });
    // Valor Final de Venda = Venda - Desconto
    const valorFinalVenda = Math.max(0, saleValue - simulation_params.discount);

    return {
      documentationCost: entrada.documentationCost,
      valorFinalVenda,
      proSolutoReal: entrada.proSolutoReal,
      entryAto: entrada.atoEfetivo,
    };
  }, [saleValue, appraisalValue, financedValue, subsidy, fgts, simulation_params.has_documentation, simulation_params.discount, simulation_params.entry_ato]);

  // Na Venda Direta o Ato já vem com o mínimo (uma vez só): o corretor aumenta se quiser.
  const atoPreenchido = useRef(false);
  useEffect(() => {
    if (!ehDireta || atoPreenchido.current || saleValue <= 0) return;
    atoPreenchido.current = true;
    if ((simulation_params.entry_ato || 0) > 0) return;
    dispatch({
      type: 'UPDATE_SIMULATION_PARAMS',
      payload: { ...simulation_params, entry_ato: Math.min(atoMinimo, limiteDoAto) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ehDireta, saleValue]);

  const updateParams = (updates: Partial<typeof simulation_params>) => {
    // Clamp discount
    if ('discount' in updates && (updates.discount ?? 0) > MAX_DISCOUNT) {
      updates.discount = MAX_DISCOUNT;
    }
    const proximos = { ...simulation_params, ...updates };
    // O Ato não passa do total a pagar, inclusive quando o desconto ou a documentação mudam
    if (saleValue > 0 && (proximos.entry_ato || 0) > totalAPagarCom(proximos)) {
      proximos.entry_ato = totalAPagarCom(proximos);
    }
    dispatch({
      type: 'UPDATE_SIMULATION_PARAMS',
      payload: proximos,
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
                <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                  {formatCurrency(saleValue)}
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Valor de Avaliação</Label>
                <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                  {formatCurrency(appraisalValue)}
                </div>
              </div>
              {!ehDireta && (
                <>
                  <div className="space-y-2">
                    <Label className="text-muted-foreground text-sm">Financiamento</Label>
                    <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                      {formatCurrency(financedValue)}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-muted-foreground text-sm">Subsídio</Label>
                    <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                      {formatCurrency(subsidy)}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-muted-foreground text-sm">FGTS</Label>
                    <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                      {formatCurrency(fgts)}
                    </div>
                  </div>
                </>
              )}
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
                {ehDireta && (
                  <p className="text-xs font-semibold text-foreground">
                    Mínimo: {formatCurrency(atoMinimo)} (40% do valor de venda final, após o desconto)
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Máximo: {formatCurrency(limiteDoAto)} (saldo mais documentação)
                </p>
              </div>

              {!ehDireta && (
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
              )}

              {!ehDireta && simulation_params.has_guarantor && (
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

              {!ehDireta && (
              <div className="space-y-2">
                <Label>Modalidade de Venda <span className="text-destructive">*</span></Label>
                <Select
                  value={simulation_params.modalidade || ''}
                  onValueChange={(value) => updateParams({ modalidade: value as 'MCMV' | 'SBPE' })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a modalidade" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MCMV">MCMV</SelectItem>
                    <SelectItem value="SBPE">SBPE</SelectItem>
                    {/* Simulações antigas gravaram "Venda Direta" aqui: mantém o valor visível. */}
                    {simulation_params.modalidade === 'Venda Direta' && (
                      <SelectItem value="Venda Direta">Venda Direta</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              )}
            </div>

            {/* Coluna 3 - Resultados calculados */}
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Ato</Label>
                <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                  {formatCurrency(calculations.entryAto)}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-muted-foreground text-sm">Documentação (5%)</Label>
                <div className="rounded-xl border border-[#d6e3f5] bg-[#f1f6fe] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums text-[#14223d]">
                  {formatCurrency(calculations.documentationCost)}
                </div>
              </div>

              {/* Cards lado a lado para Valor Final e Pró-Soluto */}
              <div className="mt-4 grid gap-3">
                {/* Valor Final de Venda */}
                <div className="rounded-2xl bg-gradient-to-br from-[#1d3658] via-[#2c5fb3] to-[#3b7ae0] p-4 text-white shadow-[0_14px_26px_-16px_rgba(44,95,179,.85)]">
                  <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#cfe0fb]">Valor Final de Venda</div>
                  <div className="mt-1 break-words text-[26px] font-bold leading-tight tracking-[-0.01em] tabular-nums">
                    {formatCurrency(calculations.valorFinalVenda)}
                  </div>
                  <p className="mt-1 text-[12.5px] text-[#cfe0fb]">Venda - Desconto</p>
                </div>

                {/* Pró-Soluto Real */}
                <div className="rounded-2xl bg-gradient-to-br from-[#0f6b43] via-[#14935c] to-[#20ac6b] p-4 text-white shadow-[0_14px_26px_-16px_rgba(20,147,92,.85)]">
                  <div className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#d3f5e4]">Pró-Soluto Real</div>
                  <div className="mt-1 break-words text-[26px] font-bold leading-tight tracking-[-0.01em] tabular-nums">
                    {formatCurrency(calculations.proSolutoReal)}
                  </div>
                  <p className="mt-1 text-[12.5px] text-[#d3f5e4]">Saldo a parcelar no fluxo (após Ato e documentação)</p>
                </div>
              </div>
            </div>
          </div>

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
                Primeiro dia do mês seguinte (somente leitura)
              </p>
            </div>
            {/* O prazo de parcelas do pró-soluto deixou de ser configurado aqui: a
                distribuição da entrada é toda manual, lançada na etapa Cálculos.
                O prazo agora é consequência do que foi lançado, não uma meta prévia. */}
          </CardContent>
        </Card>

    </div>
  );
}
