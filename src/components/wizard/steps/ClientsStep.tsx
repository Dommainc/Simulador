import { useState, useRef, useCallback } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { CPFInput } from '@/components/ui/cpf-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, User, Users, Loader2, CheckCircle2, Info } from 'lucide-react';
import type { Client } from '@/types/proposal';
import { formatCurrency, calculateTotalFamilyIncome } from '@/lib/calculations';
import { useCVCRMLookup } from '@/hooks/useCVCRMLookup';

const ESTADO_CIVIL_OPTIONS = [
  'Solteiro',
  'Casado',
  'Divorciado',
  'Viúvo',
  'Separado Judicialmente',
];

const MAX_INCOME = 99999999;

const emptyClient: Client = {
  full_name: '',
  cpf: '',
  rg: '',
  birth_date: '',
  phone: '',
  email: '',
  address: '',
  bairro: '',
  cep: '',
  monthly_income: 0,
  estado_civil: '',
  notes: '',
  isMainProponent: false,
};

function formatCEP(val: string): string {
  const cleaned = val.replace(/\D/g, '').slice(0, 8);
  if (cleaned.length <= 5) return cleaned;
  return `${cleaned.slice(0, 5)}-${cleaned.slice(5)}`;
}

function formatRG(val: string): string {
  return val.replace(/\D/g, '').slice(0, 9);
}

function validateName(name: string): boolean {
  return !/\d/.test(name);
}

function sanitizeName(val: string): string {
  return val.replace(/\d/g, '');
}

export function ClientsStep() {
  const { state, dispatch } = useProposal();
  const { clients } = state.proposal;
  const [expandedClient, setExpandedClient] = useState<number | null>(
    clients.length === 0 ? 0 : null
  );
  const { lookupByCPF, isLooking, found } = useCVCRMLookup();
  // Track which client index had the last lookup and which fields were manually edited
  const [lookupIndex, setLookupIndex] = useState<number | null>(null);
  const manuallyEdited = useRef<Record<number, Set<string>>>({});

  const addClient = () => {
    const newClient = {
      ...emptyClient,
      isMainProponent: clients.length === 0,
    };
    dispatch({ type: 'ADD_CLIENT', payload: newClient });
    setExpandedClient(clients.length);
  };

  const updateClient = (index: number, field: keyof Client, value: any) => {
    if (field === 'monthly_income' && typeof value === 'number' && value > MAX_INCOME) {
      value = MAX_INCOME;
    }
    // Track manual edits (any field except cpf)
    if (field !== 'cpf') {
      if (!manuallyEdited.current[index]) manuallyEdited.current[index] = new Set();
      manuallyEdited.current[index].add(field);
    }
    const updated = { ...clients[index], [field]: value };
    dispatch({ type: 'UPDATE_CLIENT', payload: { index, client: updated } });
  };

  const removeClient = (index: number) => {
    dispatch({ type: 'REMOVE_CLIENT', payload: index });
    if (expandedClient === index) {
      setExpandedClient(null);
    }
    delete manuallyEdited.current[index];
  };

  const setMainProponent = (index: number) => {
    const updated = clients.map((c, i) => ({
      ...c,
      isMainProponent: i === index,
    }));
    dispatch({ type: 'UPDATE_CLIENTS', payload: updated });
  };

  const handleCPFBlur = useCallback(async (index: number, cpf: string) => {
    const cleaned = cpf.replace(/\D/g, '');
    if (cleaned.length !== 11) return;

    setLookupIndex(index);
    const result = await lookupByCPF(cpf);
    if (!result) return;

    const edited = manuallyEdited.current[index] || new Set();
    const current = clients[index];
    const merged = { ...current };

    (Object.keys(result) as (keyof Client)[]).forEach((key) => {
      if (!edited.has(key) && result[key] !== undefined && result[key] !== '') {
        (merged as any)[key] = result[key];
      }
    });

    dispatch({ type: 'UPDATE_CLIENT', payload: { index, client: merged } });
  }, [clients, dispatch, lookupByCPF]);

  const totalIncome = calculateTotalFamilyIncome(clients);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-foreground">Clientes / Proponentes</h2>
          <p className="text-muted-foreground mt-1">
            Cadastre os compradores e suas informações de renda
          </p>
        </div>
        <Button onClick={addClient} className="gap-2">
          <Plus className="h-4 w-4" />
          {clients.length === 0 ? 'Adicionar Cliente' : 'Adicionar Associado'}
        </Button>
      </div>

      {clients.length > 0 && (
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {clients.length} {clients.length === 1 ? 'proponente' : 'proponentes'}
                </p>
                <p className="font-semibold text-lg">
                  Renda familiar: {formatCurrency(totalIncome)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {clients.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <User className="h-12 w-12 text-muted-foreground/50 mb-4" />
            <p className="text-muted-foreground text-center">
              Nenhum cliente cadastrado.<br />
              Clique em "Adicionar Cliente" para começar.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {clients.map((client, index) => (
            <Card
              key={index}
              className={expandedClient === index ? 'ring-2 ring-primary' : ''}
            >
              <CardHeader
                className="cursor-pointer"
                onClick={() => setExpandedClient(expandedClient === index ? null : index)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary text-sm font-semibold">
                      {index + 1}
                    </div>
                    <div>
                      <CardTitle className="text-base">
                        {client.full_name || `Cliente ${index + 1}`}
                        {client.isMainProponent && (
                          <span className="ml-2 text-xs bg-primary text-primary-foreground px-2 py-0.5 rounded-full">
                            Principal
                          </span>
                        )}
                      </CardTitle>
                      {client.cpf && (
                        <p className="text-sm text-muted-foreground">{client.cpf}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">Renda</p>
                      <p className="font-semibold">{formatCurrency(client.monthly_income)}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeClient(index);
                      }}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {expandedClient === index && (
                <CardContent className="border-t pt-6 space-y-6">
                  {clients.length > 1 && (
                    <div className="flex items-center space-x-2 p-3 rounded-lg border border-primary/20 bg-primary/5">
                      <Checkbox
                        id={`main-${index}`}
                        checked={client.isMainProponent}
                        onCheckedChange={() => setMainProponent(index)}
                      />
                      <Label
                        htmlFor={`main-${index}`}
                        className="text-sm cursor-pointer font-medium"
                      >
                        Definir como proponente principal
                      </Label>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`name-${index}`}>Nome Completo <span className="text-destructive">*</span></Label>
                      <Input
                        id={`name-${index}`}
                        value={client.full_name}
                        onChange={(e) => updateClient(index, 'full_name', sanitizeName(e.target.value))}
                        placeholder="Nome completo do cliente"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`cpf-${index}`}>CPF <span className="text-destructive">*</span></Label>
                      <div className="relative">
                        <CPFInput
                          id={`cpf-${index}`}
                          value={client.cpf}
                          onChange={(val) => updateClient(index, 'cpf', val)}
                          onBlur={() => handleCPFBlur(index, client.cpf)}
                        />
                        {isLooking && lookupIndex === index && (
                          <div className="absolute right-3 top-1/2 -translate-y-1/2">
                            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                          </div>
                        )}
                      </div>
                      {/* CV CRM feedback */}
                      {lookupIndex === index && isLooking && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Consultando CV CRM...
                        </p>
                      )}
                      {lookupIndex === index && !isLooking && found === true && (
                        <Badge variant="default" className="bg-green-600 hover:bg-green-600 text-white text-xs gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          Dados preenchidos do CV CRM
                        </Badge>
                      )}
                      {lookupIndex === index && !isLooking && found === false && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Info className="h-3 w-3" />
                          CPF não encontrado no CV CRM, preencha manualmente
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`rg-${index}`}>RG <span className="text-destructive">*</span></Label>
                      <Input
                        id={`rg-${index}`}
                        value={client.rg || ''}
                        onChange={(e) => updateClient(index, 'rg', formatRG(e.target.value))}
                        placeholder="Número do RG (máx. 9 dígitos)"
                        maxLength={9}
                        inputMode="numeric"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`birth-${index}`}>Data de Nascimento <span className="text-destructive">*</span></Label>
                      <Input
                        id={`birth-${index}`}
                        type="date"
                        value={client.birth_date || ''}
                        onChange={(e) => updateClient(index, 'birth_date', e.target.value)}
                        min="1900-01-01"
                        max={new Date().toISOString().split('T')[0]}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`estado-civil-${index}`}>Estado Civil <span className="text-destructive">*</span></Label>
                      <Select
                        value={client.estado_civil || ''}
                        onValueChange={(val) => updateClient(index, 'estado_civil', val)}
                      >
                        <SelectTrigger id={`estado-civil-${index}`}>
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {ESTADO_CIVIL_OPTIONS.map((opt) => (
                            <SelectItem key={opt} value={opt}>{opt}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`profissao-${index}`}>Profissão <span className="text-destructive">*</span></Label>
                      <Input
                        id={`profissao-${index}`}
                        value={client.profissao || ''}
                        onChange={(e) => updateClient(index, 'profissao', e.target.value)}
                        placeholder="Ex: Engenheiro, Professor..."
                      />
                    </div>
                  </div>

                  {!client.isMainProponent && clients.length > 1 && (
                    <div className="space-y-2">
                      <Label htmlFor={`vinculo-${index}`}>Vínculo com o Proponente Principal <span className="text-destructive">*</span></Label>
                      <Select
                        value={client.vinculo || ''}
                        onValueChange={(val) => updateClient(index, 'vinculo', val as 'Cônjuge' | 'Segundo Proponente')}
                      >
                        <SelectTrigger id={`vinculo-${index}`}>
                          <SelectValue placeholder="Selecione o vínculo" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Cônjuge">Cônjuge</SelectItem>
                          <SelectItem value="Segundo Proponente">Segundo Proponente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`income-${index}`}>Renda Mensal <span className="text-destructive">*</span></Label>
                      <CurrencyInput
                        id={`income-${index}`}
                        value={client.monthly_income}
                        maxDigits={8}
                        onChange={(val) => updateClient(index, 'monthly_income', Math.min(val, MAX_INCOME))}
                      />
                      <p className="text-xs text-muted-foreground">Máximo: {formatCurrency(MAX_INCOME)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`phone-${index}`}>Telefone <span className="text-destructive">*</span></Label>
                      <PhoneInput
                        id={`phone-${index}`}
                        value={client.phone || ''}
                        onChange={(val) => updateClient(index, 'phone', val)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`email-${index}`}>E-mail <span className="text-destructive">*</span></Label>
                      <Input
                        id={`email-${index}`}
                        type="email"
                        value={client.email || ''}
                        onChange={(e) => updateClient(index, 'email', e.target.value)}
                        placeholder="email@exemplo.com"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`cep-${index}`}>CEP <span className="text-destructive">*</span></Label>
                    <Input
                      id={`cep-${index}`}
                      value={client.cep || ''}
                      onChange={(e) => updateClient(index, 'cep', formatCEP(e.target.value))}
                      placeholder="00000-000"
                      maxLength={9}
                      inputMode="numeric"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`address-${index}`}>Endereço <span className="text-destructive">*</span></Label>
                    <Input
                      id={`address-${index}`}
                      value={client.address || ''}
                      onChange={(e) => updateClient(index, 'address', e.target.value)}
                      placeholder="Endereço completo"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`bairro-${index}`}>Bairro <span className="text-destructive">*</span></Label>
                    <Input
                      id={`bairro-${index}`}
                      value={client.bairro || ''}
                      onChange={(e) => updateClient(index, 'bairro', e.target.value)}
                      placeholder="Nome do bairro"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`notes-${index}`}>Observações de Atendimento</Label>
                    <Textarea
                      id={`notes-${index}`}
                      value={client.notes || ''}
                      onChange={(e) => updateClient(index, 'notes', e.target.value)}
                      placeholder="Anotações sobre o atendimento..."
                      rows={3}
                    />
                  </div>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
