import { useState, useEffect, useRef } from 'react';
import { useProposal, ProposalProvider } from '@/contexts/ProposalContext';
import { CVCRMLockProvider, useCVCRMLock } from '@/contexts/CVCRMLockContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { WizardStepper } from './WizardStepper';
import { WizardNavigation } from './WizardNavigation';
import { ClientsStep } from './steps/ClientsStep';
import { IntermediariesStep } from './steps/IntermediariesStep';
import { PropertyStep } from './steps/PropertyStep';

import { ApprovalStep } from './steps/ApprovalStep';
import { SimulationStep } from './steps/SimulationStep';
import { CalculationsStep } from './steps/CalculationsStep';
import { SummaryStep } from './steps/SummaryStep';
import type { WizardStep, ProposalData } from '@/types/proposal';
import { useToast } from '@/hooks/use-toast';
import { useAutoSave } from '@/hooks/useAutoSave';
import { calculateProSolutoSummary } from '@/lib/proSolutoCalculations';
import { formatCurrency } from '@/lib/calculations';
import { Home, Lock } from 'lucide-react';

function calculateProSolutoRealFromState(proposal: ProposalData): number {
  const summary = calculateProSolutoSummary(
    proposal.property,
    proposal.approval_letter,
    proposal.simulation_params,
    
  );
  return summary.proSolutoReal;
}

function formatCurrencySimple(value: number): string {
  return formatCurrency(Math.abs(value));
}

interface WizardContentProps {
  loadSimulation?: any;
  simulationId?: string | null;
}

function WizardContent({ loadSimulation, simulationId }: WizardContentProps) {
  const { state, nextStep, prevStep, dispatch } = useProposal();
  const { currentStep } = state;
  const [completedSteps, setCompletedSteps] = useState<WizardStep[]>([]);
  const [loaded, setLoaded] = useState(false);
  const { toast } = useToast();
  const { perfilNome, can } = useAuth();
  const { lockFields } = useCVCRMLock();
  const [statusSalvo, setStatusSalvo] = useState<string | null>(null);
  const summaryActionsRef = useRef<{ save: () => void } | null>(null);
  const gerentePreenchido = useRef(false);

  // Autosave to localStorage
  useAutoSave(state.proposal, state.currentStep);

  // Load saved simulation data if provided
  useEffect(() => {
    if (loadSimulation && !loaded) {
      setLoaded(true);
      try {
        const data = loadSimulation;

        // ── Vindo do Mapa de Disponibilidade ──────────────────────────────
        if (data._fromMapa) {
          if (data.property) {
            // A flag precisa viajar DENTRO de property: é de lá que a etapa Imóvel
            // e o crachá da unidade leem para travar os campos vindos do mapa.
            dispatch({ type: 'UPDATE_PROPERTY', payload: { ...data.property, _fromMapa: true } });
          }
          // Começa na primeira etapa (dados do cliente)
          dispatch({ type: 'SET_STEP', payload: 'clients' });
          toast({
            title: 'Unidade pré-selecionada',
            description: `Bloco/Torre: ${data.property?.block ?? ''}  |  Unidade: ${data.property?.unit ?? ''}`,
          });
          return;
        }

        // ── Carregando simulação salva ─────────────────────────────────────
        if (data.clients) dispatch({ type: 'UPDATE_CLIENTS', payload: data.clients });
        if (data.property) dispatch({ type: 'UPDATE_PROPERTY', payload: data.property });
        if (data.intermediary) dispatch({ type: 'UPDATE_INTERMEDIARY', payload: data.intermediary });
        if (data.approval_letter) dispatch({ type: 'UPDATE_APPROVAL_LETTER', payload: data.approval_letter });
        if (data.simulation_params) dispatch({
          type: 'UPDATE_SIMULATION_PARAMS',
          payload: {
            ...data.simulation_params,
            simulation_start_date: new Date().toISOString().split('T')[0],
          },
        });
        if (data.precadastro_id) dispatch({ type: 'SET_PRECADASTRO', payload: String(data.precadastro_id) });
        if (data.isManualMode && data.flow) {
          dispatch({ type: 'UPDATE_MANUAL_FLOW', payload: { isManualMode: true, flow: data.flow } });
        }
        // Cópia vinda do Duplicar: os campos atualizados pelo CV ficam travados, como na busca manual.
        if (Array.isArray(data._camposTravados) && data._camposTravados.length > 0) {
          lockFields(data._camposTravados);
        }
        dispatch({ type: 'SET_STEP', payload: 'summary' });
        setCompletedSteps(['clients', 'intermediaries', 'property', 'approval', 'simulation', 'calculations']);
        toast(data._duplicada
          ? {
              title: 'Cópia aberta',
              description: data._camposTravados?.length
                ? 'Dados atualizados do pré-cadastro. Confira os valores e salve para criar a nova simulação.'
                : 'Confira os dados e salve para criar a nova simulação.',
            }
          : {
              title: 'Simulação carregada',
              description: 'Os dados da simulação foram restaurados.',
            });
      } catch {
        toast({
          title: 'Erro ao carregar',
          description: 'Não foi possível carregar os dados da simulação.',
          variant: 'destructive',
        });
      }
    }
  }, [loadSimulation, loaded, dispatch, toast, lockFields]);

  // Simulação enviada para aprovação ou aprovada é somente leitura, a menos que a
  // pessoa tenha a permissão de editá-la. O banco recusa a gravação de qualquer forma (trigger de
  // simulacoes); aqui a tela deixa de oferecer o que seria recusado.
  useEffect(() => {
    if (!simulationId) return;
    supabase
      .from('simulacoes')
      .select('status')
      .eq('id', simulationId)
      .maybeSingle()
      .then(({ data }) => setStatusSalvo(data?.status ?? null));
  }, [simulationId]);

  const somenteLeitura =
    statusSalvo === 'cancelada' ||
    ((statusSalvo === 'aprovada' || statusSalvo === 'aguardando_aprovacao') && !can('simulacoes.editar_aprovada'));

  // Gerente automático em Intermediadores: só numa simulação NOVA, nunca ao
  // reabrir uma salva (nem vinda do Mapa) — as duas chegam por `loadSimulation`,
  // e sobrescrever o gerente histórico registrado na época seria o mesmo tipo
  // de perda silenciosa que a trava de "roda uma vez só" (abaixo) existe para
  // evitar, só que por outro caminho. `gerentePreenchido` garante que, mesmo a
  // resposta chegando depois de a pessoa já ter mexido no campo, ela não roda
  // de novo numa revisita à etapa (o componente da etapa remonta a cada troca).
  useEffect(() => {
    if (loadSimulation || gerentePreenchido.current) return;
    if (perfilNome !== 'Corretor') return;
    gerentePreenchido.current = true;

    supabase.rpc('gerente_do_meu_time').then(({ data, error }) => {
      if (error || !data) return;
      dispatch({
        type: 'UPDATE_INTERMEDIARY',
        payload: { ...state.proposal.intermediary, manager_name: data },
      });
      lockFields(['intermediary.manager_name']);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSimulation, perfilNome]);

  const validateStep = (): boolean => {
    const { clients, intermediary, property, approval_letter, simulation_params } = state.proposal;

    if (currentStep === 'clients') {
      if (clients.length === 0) {
        toast({ variant: 'destructive', title: 'Validação', description: 'Adicione ao menos um cliente.', duration: 5000 });
        return false;
      }
      for (let i = 0; i < clients.length; i++) {
        const c = clients[i];
        const missing: string[] = [];
        if (!c.full_name.trim()) missing.push('Nome');
        if (!c.cpf.trim()) missing.push('CPF');
        if (!c.rg?.trim()) missing.push('RG');
        if (!c.birth_date?.trim()) missing.push('Data de Nascimento');
        if (!c.estado_civil) missing.push('Estado Civil');
        if (!c.cep?.trim()) missing.push('CEP');
        if (!c.phone?.trim()) missing.push('Telefone');
        if (!c.email?.trim()) missing.push('E-mail');
        if (!c.address?.trim()) missing.push('Endereço');
        if (!c.bairro?.trim()) missing.push('Bairro');
        if (c.monthly_income <= 0) missing.push('Renda');
        // Associado must have vínculo
        if (!c.isMainProponent && clients.length > 1 && !c.vinculo) missing.push('Vínculo');
        if (missing.length > 0) {
          toast({
            variant: 'destructive',
            title: `Cliente ${i + 1}: campos obrigatórios`,
            description: `Preencha: ${missing.join(', ')}`,
            duration: 5000,
          });
          return false;
        }
        // RG validation removed per business requirement
      }
    }

    if (currentStep === 'intermediaries') {
      const missing: string[] = [];
      if (!intermediary.imobiliaria_name?.trim()) missing.push('Imobiliária');
      if (!intermediary.corretor_name?.trim()) missing.push('Corretor');
      if (!intermediary.manager_name?.trim()) missing.push('Gerente');
      if (!intermediary.cca_company_id && !intermediary.cca_company_name?.trim()) missing.push('CCA Responsável');
      if (missing.length > 0) {
        toast({ variant: 'destructive', title: 'Validação', description: `Preencha: ${missing.join(', ')}`, duration: 5000 });
        return false;
      }
    }

    if (currentStep === 'property') {
      const missing: string[] = [];
      if (!property.empreendimento_id) missing.push('Empreendimento');
      if (!property.block?.trim()) missing.push('Bloco / Torre');
      if (!property.unit?.trim()) missing.push('Unidade');
      if (!property.sale_value || property.sale_value <= 0) {
        toast({ variant: 'destructive', title: 'Validação', description: 'O valor de Venda deve ser maior que R$ 0,00', duration: 5000 });
        return false;
      }
      if (!property.appraisal_value || property.appraisal_value <= 0) {
        toast({ variant: 'destructive', title: 'Validação', description: 'O valor de Avaliação deve ser maior que R$ 0,00', duration: 5000 });
        return false;
      }
      if (missing.length > 0) {
        toast({ variant: 'destructive', title: 'Validação', description: `Preencha: ${missing.join(', ')}`, duration: 5000 });
        return false;
      }
    }

    if (currentStep === 'approval') {
      const missing: string[] = [];
      if (!approval_letter.financed_value || approval_letter.financed_value <= 0) missing.push('Valor Financiado');
      if (!approval_letter.first_installment || approval_letter.first_installment <= 0) missing.push('Primeira Prestação');
      if (!approval_letter.approval_observation?.trim()) missing.push('Observação da Aprovação');
      if (missing.length > 0) {
        toast({ variant: 'destructive', title: 'Validação', description: `Preencha: ${missing.join(', ')}`, duration: 5000 });
        return false;
      }
    }

    if (currentStep === 'simulation') {
      const missing: string[] = [];
      if (!simulation_params.entry_ato || simulation_params.entry_ato < 1000) {
        toast({ variant: 'destructive', title: 'Validação', description: 'O valor mínimo de Ato permitido é R$ 1.000,00', duration: 5000 });
        return false;
      }
      if (!simulation_params.payment_day) missing.push('Data do Vencimento da Parcela');
      if (!simulation_params.modalidade) missing.push('Modalidade de Venda');
      if (simulation_params.has_guarantor) {
        if (!simulation_params.guarantor_name?.trim()) missing.push('Nome do Fiador');
        if (!simulation_params.guarantor_email?.trim()) missing.push('E-mail do Fiador');
      }
      if (missing.length > 0) {
        toast({ variant: 'destructive', title: 'Validação', description: `Preencha: ${missing.join(', ')}`, duration: 5000 });
        return false;
      }
    }

    // Block advancing from calculations to summary if manual mode has unbalanced flow
    if (currentStep === 'calculations' && state.manualFlow?.isManualMode) {
      const flow = state.manualFlow.flow;
      const totalPaid = flow.reduce((sum, r) => sum + (r.proSolutoPayment || 0), 0);
      const proSolutoReal = calculateProSolutoRealFromState(state.proposal);
      const remaining = proSolutoReal - totalPaid;
      if (Math.abs(remaining) >= 0.01) {
        toast({
          variant: 'destructive',
          title: 'Saldo pendente',
          description: `Distribua todo o saldo antes de avançar. Saldo restante: ${formatCurrencySimple(remaining)}`,
          duration: 5000,
        });
        return false;
      }
    }

    return true;
  };

  const handleNext = () => {
    if (!validateStep()) return;
    if (!completedSteps.includes(currentStep)) {
      setCompletedSteps([...completedSteps, currentStep]);
    }
    nextStep();
  };

  const renderStep = () => {
    switch (currentStep) {
      case 'clients':
        return <ClientsStep />;
      case 'intermediaries':
        return <IntermediariesStep />;
      case 'property':
        return <PropertyStep />;
      case 'approval':
        return <ApprovalStep />;
      case 'simulation':
        return <SimulationStep />;
      case 'calculations':
        return <CalculationsStep />;
      case 'summary':
        return (
          <SummaryStep
            actionsRef={summaryActionsRef}
            initialSimulationId={simulationId}
            somenteLeitura={somenteLeitura}
            onEnviada={() => setStatusSalvo('aguardando_aprovacao')}
          />
        );
      default:
        return <ClientsStep />;
    }
  };

  const { property } = state.proposal;
  const fromMapa = (property as any)?._fromMapa;

  // Resumo da unidade escolhida no mapa. Fica no cabeçalho do wizard (fora do
  // conteúdo da etapa), então acompanha o corretor nas 7 etapas sem repetição.
  const resumoMapa = [
    { rotulo: 'Empreendimento', valor: property?.empreendimento_name },
    { rotulo: 'Bloco / Torre',  valor: property?.block },
    { rotulo: 'Unidade',        valor: property?.unit },
    { rotulo: 'Pré-cadastro', valor: state.proposal.precadastro_id },
  ].filter((item) => !!item.valor);

  return (
    <div className="flex min-w-0 w-full max-w-full flex-col h-full">
      <div className="min-w-0 border-b bg-card px-3 sm:px-6 py-4 space-y-3">
        <WizardStepper completedSteps={completedSteps} />
        {(fromMapa || state.proposal.precadastro_id) && resumoMapa.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-primary/20 bg-primary/5 px-4 py-2.5 select-none">
            <Home className="h-4 w-4 shrink-0 text-primary" />
            {resumoMapa.map((item) => (
              <div key={item.rotulo} className="flex min-w-0 max-w-full flex-wrap items-baseline gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {item.rotulo}
                </span>
                <span className="min-w-0 break-words text-sm font-medium text-primary">{item.valor}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      
      <div className="min-w-0 max-w-full flex-1 p-3 sm:p-6">
        {somenteLeitura && (
          <div className="mb-6 flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <strong>
                {statusSalvo === 'cancelada' ? 'Simulação cancelada' : statusSalvo === 'aprovada' ? 'Simulação aprovada' : 'Simulação enviada para aprovação'} — somente leitura.
              </strong>{' '}
              {statusSalvo === 'cancelada'
                ? 'O cancelamento foi registrado no histórico. Esta simulação não pode ser alterada nem reenviada para aprovação.'
                : statusSalvo === 'aprovada'
                ? 'Os dados não podem ser alterados depois da aprovação. Para fazer mudanças, duplique a simulação em Meus Registros e envie a nova versão para aprovação.'
                : 'Os dados não podem ser alterados enquanto ela aguarda a decisão de quem aprova. Se for rejeitada, você poderá corrigi-la e reenviar.'}
            </p>
          </div>
        )}
        {/* fieldset disabled desliga todos os campos e botões da etapa de uma vez.
            O Resumo fica de fora: ali ficam PDF e apresentação, que continuam valendo. */}
        {somenteLeitura && currentStep !== 'summary' ? (
          <fieldset disabled className="m-0 min-w-0 border-0 p-0 opacity-90">
            {renderStep()}
          </fieldset>
        ) : (
          renderStep()
        )}
      </div>
      
      <WizardNavigation
        onPrev={prevStep}
        onNext={currentStep === 'summary' ? () => summaryActionsRef.current?.save() : handleNext}
        canGoBack={currentStep !== 'clients'}
        canGoNext={!(somenteLeitura && currentStep === 'summary')}
        isLastStep={currentStep === 'summary'}
      />
    </div>
  );
}

interface ProposalWizardProps {
  loadSimulation?: any;
  simulationId?: string | null;
}

export function ProposalWizard({ loadSimulation, simulationId }: ProposalWizardProps) {
  return (
    <ProposalProvider>
      <CVCRMLockProvider>
        <WizardContent loadSimulation={loadSimulation} simulationId={simulationId} />
      </CVCRMLockProvider>
    </ProposalProvider>
  );
}
