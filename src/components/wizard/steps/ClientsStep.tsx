import { useRef, useState } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { tipoDaSimulacao } from '@/lib/tiposDeVenda';
import { useCVCRMLock } from '@/contexts/CVCRMLockContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LockedInput } from '@/components/ui/locked-input';
import { LockedSelect } from '@/components/ui/locked-select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { CPFInput } from '@/components/ui/cpf-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, User, Users, Loader2, Search, CheckCircle, AlertTriangle, XCircle } from 'lucide-react';
import type { Client } from '@/types/proposal';
import { formatCurrency, calculateTotalFamilyIncome } from '@/lib/calculations';
import { useCVCRMLookup } from '@/hooks/useCVCRMLookup';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { buscarCep, mesclarEndereco, somenteDigitos, type CamposDeEndereco } from '@/lib/cep';

const ESTADO_CIVIL_OPTIONS = [
  'Solteiro',
  'Casado',
  'Viúvo',
  'Divorciado',
  'Separado',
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
  return val.replace(/\D/g, '').slice(0, 11);
}

function sanitizeName(val: string): string {
  return val.replace(/\d/g, '');
}

function sanitizeEstadoCivil(valor: string): string {
  const opcoes = ['Solteiro', 'Casado', 'Viúvo', 'Divorciado', 'Separado'];
  return opcoes.find(o => o.toLowerCase() === valor.toLowerCase()) || '';
}

export function ClientsStep() {
  const { state, dispatch } = useProposal();
  const { clients } = state.proposal;
  const { empreendimentos } = useEmpreendimentoData();
  const { isLocked, lockFields } = useCVCRMLock();
  const [expandedClient, setExpandedClient] = useState<number | null>(
    clients.length === 0 ? 0 : null
  );

  // CV CRM lookup state (shared, since only one client is expanded at a time)
  const [cvCrmId, setCvCrmId] = useState('');
  const { lookupById, isLooking, status } = useCVCRMLookup();

  // Busca de endereço pelo CEP (ver src/lib/cep.ts). O estado da busca é por cliente.
  type StatusCep = { estado: 'buscando' | 'ok' | 'nao_encontrado' | 'erro'; local?: string };
  const [statusCep, setStatusCep] = useState<Record<number, StatusCep | undefined>>({});
  const clientsRef = useRef(clients);
  clientsRef.current = clients;
  const cepPedido = useRef<Record<number, string>>({});            // último CEP pedido, por cliente (descarta resposta velha)
  const autoPreenchido = useRef<Record<number, Partial<CamposDeEndereco>>>({}); // o que a busca escreveu por último

  const handleCepChange = async (index: number, valor: string) => {
    const formatado = formatCEP(valor);
    updateClient(index, 'cep', formatado);

    const digitos = somenteDigitos(formatado);
    if (digitos.length !== 8) {
      cepPedido.current[index] = '';
      setStatusCep((p) => ({ ...p, [index]: undefined }));
      return;
    }

    cepPedido.current[index] = digitos;
    setStatusCep((p) => ({ ...p, [index]: { estado: 'buscando' } }));
    try {
      const endereco = await buscarCep(digitos);
      if (cepPedido.current[index] !== digitos) return; // o CEP mudou enquanto buscava
      if (!endereco) {
        setStatusCep((p) => ({ ...p, [index]: { estado: 'nao_encontrado' } }));
        return;
      }
      const atual = clientsRef.current[index];
      if (!atual) return;

      const antes = { address: atual.address || '', bairro: atual.bairro || '' };
      const depois = mesclarEndereco(antes, endereco, autoPreenchido.current[index] as CamposDeEndereco | undefined);
      autoPreenchido.current[index] = {
        address: depois.address !== antes.address ? depois.address : autoPreenchido.current[index]?.address,
        bairro: depois.bairro !== antes.bairro ? depois.bairro : autoPreenchido.current[index]?.bairro,
      };
      if (depois.address !== antes.address || depois.bairro !== antes.bairro) {
        dispatch({ type: 'UPDATE_CLIENT', payload: { index, client: { ...atual, address: depois.address, bairro: depois.bairro } } });
      }
      const local = [endereco.cidade, endereco.uf].filter(Boolean).join(' - ');
      setStatusCep((p) => ({ ...p, [index]: { estado: 'ok', local } }));

      // Próximo passo natural: completar com número e complemento.
      if (depois.address !== antes.address) {
        setTimeout(() => {
          if (document.activeElement?.id !== `cep-${index}`) return; // a pessoa já foi para outro campo
          const campo = document.getElementById(`address-${index}`) as HTMLInputElement | null;
          if (campo) {
            campo.focus();
            campo.setSelectionRange(campo.value.length, campo.value.length);
          }
        }, 50);
      }
    } catch {
      if (cepPedido.current[index] === digitos) {
        setStatusCep((p) => ({ ...p, [index]: { estado: 'erro' } }));
      }
    }
  };

  const addClient = () => {
    const newClient = {
      ...emptyClient,
      isMainProponent: clients.length === 0,
    };
    dispatch({ type: 'ADD_CLIENT', payload: newClient });
    setExpandedClient(clients.length);
    setCvCrmId('');
  };

  const updateClient = (index: number, field: keyof Client, value: any) => {
    if (field === 'monthly_income' && typeof value === 'number' && value > MAX_INCOME) {
      value = MAX_INCOME;
    }
    const updated = { ...clients[index], [field]: value };
    dispatch({ type: 'UPDATE_CLIENT', payload: { index, client: updated } });
  };

  const removeClient = (index: number) => {
    dispatch({ type: 'REMOVE_CLIENT', payload: index });
    // Os índices dos clientes seguintes mudam: zera o controle da busca de CEP.
    cepPedido.current = {};
    autoPreenchido.current = {};
    setStatusCep({});
    if (expandedClient === index) {
      setExpandedClient(null);
    }
  };

  const setMainProponent = (index: number) => {
    const updated = clients.map((c, i) => ({
      ...c,
      isMainProponent: i === index,
    }));
    dispatch({ type: 'UPDATE_CLIENTS', payload: updated });
  };

  const handleCVCRMLookup = async () => {
    const resultado = await lookupById(cvCrmId);
    if (!resultado) return;

    // Guarda o número com a simulação: a duplicação consulta de novo o mesmo pré-cadastro.
    dispatch({ type: 'SET_PRECADASTRO', payload: cvCrmId.trim() });

    // 1. Preencher cliente principal no card atual (índice 0)
    dispatch({
      type: 'UPDATE_CLIENT',
      payload: {
        index: 0,
        client: {
          ...state.proposal.clients[0],
          ...resultado.clientePrincipal,
          // Sem RG no pré-cadastro, mantém o que já foi digitado.
          rg: resultado.clientePrincipal.rg || state.proposal.clients[0]?.rg || '',
          estado_civil: sanitizeEstadoCivil(resultado.clientePrincipal.estado_civil || ''),
          isMainProponent: true,
        },
      },
    });

    // 2. Remover associados existentes (índices > 0)
    const clientesAtuais = state.proposal.clients;
    for (let i = clientesAtuais.length - 1; i >= 1; i--) {
      dispatch({ type: 'REMOVE_CLIENT', payload: i });
    }

    // 3. Adicionar cada associado como novo cliente com renda calculada
    for (const assoc of resultado.associados) {
      dispatch({
        type: 'ADD_CLIENT',
        payload: {
          full_name:      assoc.full_name      || '',
          cpf:            assoc.cpf            || '',
          rg:             assoc.rg             || '',
          phone:          assoc.phone          || '',
          email:          assoc.email          || '',
          birth_date:     assoc.birth_date     || '',
          estado_civil:   sanitizeEstadoCivil(assoc.estado_civil || ''),
          monthly_income: assoc.monthly_income || 0,
          address:        '',
          bairro:         '',
          cep:            '',
          profissao:      '',
          vinculo:        (assoc.vinculo as any) || 'Segundo Proponente',
          isMainProponent: false,
        },
      });
    }

    // 4. Preencher intermediadores — buscar UUID da CCA pelo nome
    const inter = resultado.intermediario;
    let ccaId = '';
    const ccaNome = inter.cca_company_name;
    if (ccaNome) {
      const { data: ccaData } = await supabase
        .from('cca_companies')
        .select('id, name')
        .ilike('name', `%${ccaNome}%`)
        .limit(1)
        .single();
      if (ccaData) ccaId = ccaData.id;
    }

    dispatch({
      type: 'UPDATE_INTERMEDIARY',
      payload: {
        ...state.proposal.intermediary,
        imobiliaria_name: inter.imobiliaria_name,
        corretor_name:    inter.corretor_name,
        corretor_user_id: inter.corretor_user_id,
        // Gerente do time do corretor, lido do CV pela função de servidor. Sem ele, mantém o que já estava.
        manager_name:     inter.manager_name?.trim() || state.proposal.intermediary.manager_name,
        cca_company_id:   ccaId,
        cca_company_name: ccaNome,
      },
    });

    // 5. Preencher carta de aprovação com dados financeiros.
    // Venda Direta não tem financiamento: a carta fica zerada e o que vale do CV é o ato.
    const fin = resultado.financeiro;
    const ehDireta = tipoDaSimulacao(state.proposal.simulation_params) === 'direta';
    const atoDoCv = ehDireta && (fin.valor_ato ?? 0) > 0 ? fin.valor_ato : undefined;
    // Os dispatches de parâmetros abaixo partem do mesmo estado: o ato entra em todos.
    const paramsBase = {
      ...state.proposal.simulation_params,
      ...(atoDoCv !== undefined ? { entry_ato: atoDoCv } : {}),
    };
    let paramsGravados = false;
    if (!ehDireta) {
      dispatch({
        type: 'UPDATE_APPROVAL_LETTER',
        payload: {
          ...state.proposal.approval_letter,
          approved_value:    fin.valor_aprovado,
          financed_value:    fin.valor_aprovado,
          subsidy:           fin.valor_subsidio,
          fgts:              fin.valor_fgts,
          first_installment: fin.valor_prestacao,
        },
      });
    }

    // 6. Buscar UUID do empreendimento pelo nome e preencher imóvel
    const empNome = resultado.empreendimento_nome;
    if (empNome) {
      const { data: empData } = await supabase
        .from('empreendimentos')
        .select('id, name')
        .ilike('name', `%${empNome}%`)
        .limit(1)
        .single();

      if (empData) {
        const empCompleto = empreendimentos.find(e => e.id === empData.id);
        // Se o pré-cadastro trouxe outro empreendimento, os ids do CV da unidade anterior deixam de valer.
        const trocouEmpreendimento = empData.id !== state.proposal.property.empreendimento_id;
        dispatch({
          type: 'UPDATE_PROPERTY',
          payload: {
            ...state.proposal.property,
            empreendimento_id:   empData.id,
            empreendimento_name: empData.name,
            appraisal_value:     fin.valor_avaliacao > 0 ? fin.valor_avaliacao : state.proposal.property.appraisal_value,
            ...(trocouEmpreendimento ? { cv_idempreendimento: undefined, cv_idunidade: undefined } : {}),
          },
        });
        if (empCompleto) {
          dispatch({
            type: 'UPDATE_SIMULATION_PARAMS',
            payload: {
              ...paramsBase,
              construction_months: empCompleto.constructionMonths,
            },
          });
          paramsGravados = true;
        }
      }
    } else if (fin.valor_avaliacao > 0) {
      dispatch({
        type: 'UPDATE_PROPERTY',
        payload: {
          ...state.proposal.property,
          appraisal_value: fin.valor_avaliacao,
        },
      });
    }

    // Ato do CV na Venda Direta (o campo continua editável no simulador).
    if (atoDoCv !== undefined && !paramsGravados) {
      dispatch({ type: 'UPDATE_SIMULATION_PARAMS', payload: paramsBase });
    }

    // Lock fields that were auto-filled
    const fieldsToLock: string[] = [
      'clients.0.full_name', 'clients.0.cpf', 'clients.0.phone',
      'clients.0.email', 'clients.0.birth_date', 'clients.0.estado_civil',
      'clients.0.monthly_income',
      'intermediary.imobiliaria_name', 'intermediary.corretor_name', 'intermediary.cca_company_id',
      ...(ehDireta ? [] : ['approval.financed_value', 'approval.subsidy', 'approval.fgts', 'approval.first_installment']),
    ];
    resultado.associados.forEach((_, i) => {
      ['full_name','cpf','phone','email','birth_date','estado_civil','monthly_income'].forEach(f => {
        fieldsToLock.push(`clients.${i + 1}.${f}`);
      });
    });
    if (resultado.empreendimento_nome) {
      fieldsToLock.push('property.empreendimento_id', 'property.appraisal_value');
    }
    lockFields(fieldsToLock);

    // 7. Toast de confirmação
    const temAssociado = resultado.associados.length > 0;
    toast({
      title: "Dados preenchidos do CV CRM",
      description: temAssociado
        ? `Cliente principal e ${resultado.associados.length} associado(s) adicionados automaticamente. Preencha manualmente: CEP (o endereço e o bairro vêm do CEP) e o RG, se não vier do pré-cadastro.`
        : "Dados do cliente preenchidos. Preencha manualmente: CEP (o endereço e o bairro vêm do CEP) e o RG, se não vier do pré-cadastro.",
    });
  };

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
        <Button onClick={addClient} className="gap-2" disabled={clients.length >= 6}>
          <Plus className="h-4 w-4" />
          {clients.length === 0 ? 'Adicionar Cliente' : clients.length >= 6 ? 'Limite atingido (6)' : 'Adicionar Associado'}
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
                onClick={() => {
                  const next = expandedClient === index ? null : index;
                  setExpandedClient(next);
                  if (next !== null) setCvCrmId('');
                }}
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
                  {/* CV CRM Lookup Block */}
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Search className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium text-foreground">Buscar pelo CV CRM</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Informe o ID do pré-cadastro do cliente no CV CRM para preencher os dados automaticamente.
                    </p>
                    <div className="flex gap-2">
                      <Input
                        placeholder="ID do pré-cadastro"
                        value={cvCrmId}
                        onChange={(e) => setCvCrmId(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleCVCRMLookup()}
                        className="h-9 text-sm"
                      />
                      <Button
                        size="sm"
                        onClick={() => handleCVCRMLookup()}
                        disabled={isLooking || !cvCrmId.trim()}
                        className="gap-1.5 shrink-0"
                      >
                        {isLooking ? (
                          <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Buscando...</>
                        ) : (
                          <><Search className="h-3.5 w-3.5" /> Buscar</>
                        )}
                      </Button>
                    </div>

                    {status === 'found' && (
                      <div className="flex items-center gap-1.5 text-xs text-primary">
                        <CheckCircle className="h-3.5 w-3.5" />
                        Dados preenchidos com sucesso a partir do CV CRM.
                      </div>
                    )}
                    {status === 'not_found' && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        ID não encontrado no CV CRM. Preencha os dados manualmente.
                      </div>
                    )}
                    {status === 'unauthorized' && (
                      <div className="flex items-start gap-1.5 text-xs text-destructive">
                        <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>
                          Este pré-cadastro pertence a outro corretor. Você só pode consultar
                          pré-cadastros vinculados a você no CV CRM.
                        </span>
                      </div>
                    )}
                    {status === 'error' && (
                      <div className="flex items-center gap-1.5 text-xs text-destructive">
                        <XCircle className="h-3.5 w-3.5" />
                        Erro ao conectar com o CV CRM. Tente novamente.
                      </div>
                    )}
                  </div>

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
                      <LockedInput
                        locked={isLocked(`clients.${index}.full_name`)}
                        fieldLabel="Nome Completo"
                        id={`name-${index}`}
                        value={client.full_name}
                        onChange={(e) => updateClient(index, 'full_name', sanitizeName(e.target.value))}
                        placeholder="Nome completo do cliente"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`cpf-${index}`}>CPF <span className="text-destructive">*</span></Label>
                      {isLocked(`clients.${index}.cpf`) ? (
                        <LockedInput
                          locked
                          fieldLabel="CPF"
                          value={client.cpf}
                          readOnly
                        />
                      ) : (
                        <CPFInput
                          id={`cpf-${index}`}
                          value={client.cpf}
                          onChange={(val) => updateClient(index, 'cpf', val)}
                        />
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`rg-${index}`}>RG / CNH <span className="text-destructive">*</span></Label>
                      <Input
                        id={`rg-${index}`}
                        value={client.rg || ''}
                        onChange={(e) => updateClient(index, 'rg', formatRG(e.target.value))}
                        placeholder="Número do RG ou CNH (máx. 11 dígitos)"
                        maxLength={11}
                        inputMode="numeric"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`birth-${index}`}>Data de Nascimento <span className="text-destructive">*</span></Label>
                      <LockedInput
                        locked={isLocked(`clients.${index}.birth_date`)}
                        fieldLabel="Data de Nascimento"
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
                      <LockedSelect
                        locked={isLocked(`clients.${index}.estado_civil`)}
                        fieldLabel="Estado Civil"
                        displayValue={client.estado_civil}
                      >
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
                      </LockedSelect>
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
                      {isLocked(`clients.${index}.monthly_income`) ? (
                        <LockedInput
                          locked
                          fieldLabel="Renda Mensal"
                          value={formatCurrency(client.monthly_income)}
                          readOnly
                        />
                      ) : (
                        <CurrencyInput
                          id={`income-${index}`}
                          value={client.monthly_income}
                          maxDigits={8}
                          onChange={(val) => updateClient(index, 'monthly_income', Math.min(val, MAX_INCOME))}
                        />
                      )}
                      <p className="text-xs text-muted-foreground">Máximo: {formatCurrency(MAX_INCOME)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor={`phone-${index}`}>Telefone <span className="text-destructive">*</span></Label>
                      {isLocked(`clients.${index}.phone`) ? (
                        <LockedInput
                          locked
                          fieldLabel="Telefone"
                          value={client.phone || ''}
                          readOnly
                        />
                      ) : (
                        <PhoneInput
                          id={`phone-${index}`}
                          value={client.phone || ''}
                          onChange={(val) => updateClient(index, 'phone', val)}
                        />
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`email-${index}`}>E-mail <span className="text-destructive">*</span></Label>
                      <LockedInput
                        locked={isLocked(`clients.${index}.email`)}
                        fieldLabel="E-mail"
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
                      onChange={(e) => handleCepChange(index, e.target.value)}
                      placeholder="00000-000"
                      maxLength={9}
                      inputMode="numeric"
                    />
                    {statusCep[index]?.estado === 'buscando' && (
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" /> Buscando endereço...
                      </p>
                    )}
                    {statusCep[index]?.estado === 'ok' && (
                      <p className="text-xs text-muted-foreground">
                        {statusCep[index]?.local ? `${statusCep[index]?.local} — ` : ''}complete o endereço com número e complemento.
                      </p>
                    )}
                    {statusCep[index]?.estado === 'nao_encontrado' && (
                      <p className="text-xs text-amber-600">CEP não encontrado. Confira o número ou preencha o endereço manualmente.</p>
                    )}
                    {statusCep[index]?.estado === 'erro' && (
                      <p className="text-xs text-amber-600">Não foi possível consultar o CEP agora. Preencha o endereço manualmente.</p>
                    )}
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
