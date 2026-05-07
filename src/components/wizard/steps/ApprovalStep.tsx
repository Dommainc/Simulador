import { useProposal } from '@/contexts/ProposalContext';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FileCheck, BadgeDollarSign, Landmark, ClipboardCheck } from 'lucide-react';
import { formatCurrency } from '@/lib/calculations';

const MAX_CURRENCY_8_DIGITS = 99999999;

export function ApprovalStep() {
  const { state, dispatch } = useProposal();
  const { approval_letter } = state.proposal;

  const updateField = (field: string, value: any) => {
    // Clamp currency fields to 8 digits
    if (['financed_value', 'first_installment', 'subsidy', 'fgts'].includes(field) && typeof value === 'number' && value > MAX_CURRENCY_8_DIGITS) {
      value = MAX_CURRENCY_8_DIGITS;
    }
    dispatch({
      type: 'UPDATE_APPROVAL_LETTER',
      payload: { ...approval_letter, [field]: value },
    });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">Carta de Aprovação</h2>
        <p className="text-muted-foreground mt-1">
          Insira os dados da carta de aprovação do financiamento
        </p>
      </div>

      {/* Summary Cards */}
      {approval_letter.financed_value > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <Card className="stat-card">
            <p className="text-xs text-muted-foreground">1ª Prestação</p>
            <p className="text-lg font-bold text-primary">
              {formatCurrency(approval_letter.first_installment)}
            </p>
          </Card>
          <Card className="stat-card">
            <p className="text-xs text-muted-foreground">FGTS</p>
            <p className="text-lg font-bold text-info">
              {formatCurrency(approval_letter.fgts)}
            </p>
          </Card>
          <Card className="stat-card">
            <p className="text-xs text-muted-foreground">Subsídio</p>
            <p className="text-lg font-bold text-success">
              {formatCurrency(approval_letter.subsidy)}
            </p>
          </Card>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Valores */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileCheck className="h-5 w-5 text-primary" />
              Valores
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Valor Financiado <span className="text-destructive">*</span></Label>
              <CurrencyInput
                value={approval_letter.financed_value}
                maxDigits={8}
                onChange={(val) => updateField('financed_value', val)}
              />
            </div>
            <div className="space-y-2">
              <Label>Primeira Prestação (estimada) <span className="text-destructive">*</span></Label>
              <CurrencyInput
                value={approval_letter.first_installment}
                maxDigits={8}
                onChange={(val) => updateField('first_installment', val)}
              />
              <p className="text-xs text-muted-foreground">
                Valor usado para calcular a Taxa de Evolução de Obra
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Benefícios */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BadgeDollarSign className="h-5 w-5 text-success" />
              Benefícios
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Subsídio (MCMV)</Label>
              <CurrencyInput
                value={approval_letter.subsidy}
                maxDigits={8}
                onChange={(val) => updateField('subsidy', val)}
              />
            </div>
            <div className="space-y-2">
              <Label>FGTS</Label>
              <CurrencyInput
                value={approval_letter.fgts}
                maxDigits={8}
                onChange={(val) => updateField('fgts', val)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Banco */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Landmark className="h-5 w-5 text-primary" />
              Banco
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Banco</Label>
              <Select
                value={approval_letter.bank}
                onValueChange={(val) => updateField('bank', val)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Caixa">Caixa Econômica</SelectItem>
                  <SelectItem value="Itaú">Itaú</SelectItem>
                  <SelectItem value="Santander">Santander</SelectItem>
                  <SelectItem value="Bradesco">Bradesco</SelectItem>
                  <SelectItem value="Sicoob">Sicoob</SelectItem>
                  <SelectItem value="Outros">Outros</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Sistema de Amortização</Label>
              <Select
                value={approval_letter.amortization_system}
                onValueChange={(val) => updateField('amortization_system', val)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SAC">SAC</SelectItem>
                  <SelectItem value="PRICE">PRICE</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Observação da Aprovação */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ClipboardCheck className="h-5 w-5 text-primary" />
            Observação da Aprovação <span className="text-destructive">*</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            <Label>Status da aprovação do cliente <span className="text-destructive">*</span></Label>
            <Select
              value={approval_letter.approval_observation || ''}
              onValueChange={(val) => updateField('approval_observation', val)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Selecione o status de aprovação" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Cliente Aprovado">Cliente Aprovado</SelectItem>
                <SelectItem value="Cliente Condicionado – Comprometimento de Renda">Cliente Condicionado – Comprometimento de Renda</SelectItem>
                <SelectItem value="Cliente Condicionado – Bacen (Dívida no Banco Central)">Cliente Condicionado – Bacen (Dívida no Banco Central)</SelectItem>
                <SelectItem value="Cliente Condicionado – Imposto de Renda Futuro">Cliente Condicionado – Imposto de Renda Futuro</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Este campo é obrigatório e será utilizado na geração do PDF da proposta.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
