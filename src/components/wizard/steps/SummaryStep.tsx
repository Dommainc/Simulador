import { useMemo, useState, useEffect, type MutableRefObject } from 'react';
import { Input } from '@/components/ui/input';
import { useNavigate } from 'react-router-dom';
import { useProposal } from '@/contexts/ProposalContext';
import { useCVCRMLookup } from '@/hooks/useCVCRMLookup';
import { useAuth } from '@/contexts/AuthContext';
import { useSidebar } from '@/components/ui/sidebar';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Users,
  Building,
  FileText,
  Download,
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  Loader2,
  Check,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Send,
  History,
} from 'lucide-react';
import { HistoricoAprovacaoDialog } from '@/components/simulacoes/HistoricoAprovacaoDialog';
import { corretorVinculado } from '@/lib/corretorVinculado';
import { tipoDaSimulacao } from '@/lib/tiposDeVenda';
import { PendenciasDetalhe } from '@/components/wizard/PendenciasDetalhe';
import { AssinaturaDialog, EtiquetaAssinatura } from '@/components/simulacoes/AssinaturaDialog';
import { acaoDeAssinatura, type AssinaturaSimulacao } from '@/lib/assinatura';
import { assinaturaDisponivel, listarAssinaturas } from '@/lib/assinaturaApi';
import { escopoDeSimulacoes } from '@/lib/permissoes';
import { patchEnviarParaAprovacao } from '@/lib/simulacaoStatus';
import { motivoQueImpedeEnvio, mensagemDoErroDeEnvio } from '@/lib/envioAprovacao';
import {
  calculateProSolutoSummary,
  generateIncomeBasedProSolutoFlow,
} from '@/lib/proSolutoCalculations';
import {
  calculateTotalFamilyIncome,
  formatCurrency,
} from '@/lib/calculations';

import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { clearDraft } from '@/hooks/useAutoSave';

interface SummaryStepProps {
  actionsRef?: MutableRefObject<{ save: () => void } | null>;
  initialSimulationId?: string | null;
  /** Simulação enviada ou aprovada e sem a permissão de editá-la: nada é gravado daqui. */
  somenteLeitura?: boolean;
  /** Avisa o wizard que a simulação acabou de ser enviada, para ele travar a edição na hora. */
  onEnviada?: () => void;
  /** Status gravado da simulação aberta: a assinatura eletrônica só aparece com ela aprovada. */
  statusSalvo?: string | null;
}

export function SummaryStep({ actionsRef, initialSimulationId, somenteLeitura = false, onEnviada, statusSalvo }: SummaryStepProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { state, dispatch, togglePresentationMode } = useProposal();
  const { user, can } = useAuth();
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const { setOpen: setSidebarOpen, setOpenMobile } = useSidebar();
  const { proposal, isPresentationMode } = state;
  const { clients, intermediary, property, approval_letter, simulation_params } = proposal;
  // Venda Direta: sem Carta de Aprovação, financiamento, taxa de obra nem teto de renda.
  const ehDireta = tipoDaSimulacao(simulation_params) === 'direta';

  // Assinatura eletrônica (só no ambiente de desenvolvimento, simulação aprovada).
  const [assinaturaCartaoAberto, setAssinaturaCartaoAberto] = useState(false);
  const [assinaturaDoCartao, setAssinaturaDoCartao] = useState<AssinaturaSimulacao | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [savedSimulationId, setSavedSimulationId] = useState<string | null>(initialSimulationId || null);
  useEffect(() => {
    if (!assinaturaDisponivel || !savedSimulationId || statusSalvo !== 'aprovada') return;
    listarAssinaturas()
      .then((todas) => setAssinaturaDoCartao(todas[savedSimulationId] ?? null))
      .catch(() => setAssinaturaDoCartao(null));
  }, [savedSimulationId, statusSalvo]);
  const [justSaved, setJustSaved] = useState(false);
  const [isSendingApproval, setIsSendingApproval] = useState(false);
  const [sentForApproval, setSentForApproval] = useState(false);
  // ID do pré-cadastro (CV CRM): obrigatório para enviar. "Salvo" é o valor que está gravado no banco.
  const precadastroAtual = (state.proposal.precadastro_id ?? '').trim();
  const [precadastroSalvo, setPrecadastroSalvo] = useState(initialSimulationId ? precadastroAtual : '');
  const temPrecadastro = precadastroAtual !== '';
  const precadastroPendente = precadastroAtual !== precadastroSalvo.trim();
  // O ID só vale depois da consulta ao CV CRM confirmar que o pré-cadastro é do corretor logado.
  const { lookupById, isLooking: verificandoPrecadastro, status: statusPrecadastro } = useCVCRMLookup();
  const [precadastroVerificado, setPrecadastroVerificado] = useState(precadastroAtual);
  const precadastroNaoVerificado = precadastroAtual !== precadastroVerificado.trim();

  // Inicializa sentForApproval a partir do status salvo no banco. Simulação
  // rejeitada NÃO conta como enviada: é o caminho de volta, o corretor corrige e reenvia.
  useEffect(() => {
    if (!initialSimulationId) return;
    supabase
      .from('simulacoes')
      .select('status, dados_completos')
      .eq('id', initialSimulationId)
      .single()
      .then(({ data }) => {
        // O ID pode ter sido buscado na etapa de clientes e ainda não estar gravado.
        const gravado = data?.dados_completos as { precadastro_id?: string | null } | null;
        if (data) setPrecadastroSalvo(gravado?.precadastro_id ?? '');
        if (data && ['aguardando_aprovacao', 'aprovada', 'cancelada'].includes(data.status)) {
          setSentForApproval(true);
        }
      });
  }, [initialSimulationId]);

  const totalIncome = useMemo(() => calculateTotalFamilyIncome(clients), [clients]);

  const summary = useMemo(
    () => calculateProSolutoSummary(property, approval_letter, simulation_params),
    [property, approval_letter, simulation_params]
  );

  const { getById: getEmpreendimentoById } = useEmpreendimentoData();

  const empreendimento = useMemo(
    () => getEmpreendimentoById(property.empreendimento_id || ''),
    [property.empreendimento_id, getEmpreendimentoById]
  );

  const flowResult = useMemo(
    () => generateIncomeBasedProSolutoFlow(summary, simulation_params, totalIncome, property, empreendimento),
    [summary, simulation_params, totalIncome, property, empreendimento]
  );

  const { flow: autoFlow, monthlyIncomeCeiling, commitmentPercentage } = flowResult;

  // Use the exact flow from CalculationsStep (via context) to ensure PDF matches the UI table.
  // Falls back to locally computed autoFlow only if context hasn't been populated yet.
  const manualFlowState = state.manualFlow;
  const contextAutoFlow = state.calculatedFlow;
  const flow = manualFlowState?.isManualMode
    ? manualFlowState.flow
    : (contextAutoFlow ?? autoFlow);

  // Saldo em aberto: como o parcelamento da entrada é preenchido manualmente, o
  // que importa é a diferença entre o pró-soluto devido e a soma digitada no
  // fluxo — e não o residualBalance devolvido pelo gerador, que hoje equivale ao
  // pró-soluto inteiro (nada é distribuído automaticamente).
  const somaDigitada = flow.reduce((s: number, r: any) => s + (r.proSolutoPayment || 0), 0);
  const saldoEmAberto = Math.max(0, summary.proSolutoReal - somaDigitada);
  const temSaldoEmAberto = saldoEmAberto > 0.01;

  const canExportPdf = true;
  const pdfDisabledReason = '';

  const mainClient = clients.find((c) => c.isMainProponent) || clients[0];

  const handlePresentationMode = () => {
    togglePresentationMode();
    if (!isPresentationMode) {
      // Entering presentation mode - close sidebar
      setSidebarOpen(false);
      setOpenMobile(false);
    } else {
      // Leaving presentation mode - open sidebar
      setSidebarOpen(true);
    }
  };

  /** Dados do PDF da intenção, usados no download e no envio para assinatura. */
  const dadosDoPdf = () => ({
    clients,
    property,
    intermediary,
    summary,
    flow,
    simulationDate: simulation_params.simulation_start_date,
    constructionMonths: empreendimento?.constructionMonths || simulation_params.construction_months,
    monthlyIncomeCeiling,
    commitmentPercentage,
    totalFamilyIncome: totalIncome,
    hasResidualBalance: temSaldoEmAberto,
    residualBalance: saldoEmAberto,
    hasGuarantor: simulation_params.has_guarantor,
    guarantorName: simulation_params.guarantor_name,
    guarantorEmail: simulation_params.guarantor_email,
    modalidade: simulation_params.modalidade,
    simulationId: savedSimulationId || undefined,
    bank: approval_letter.bank,
    amortizationSystem: approval_letter.amortization_system,
    approvalObservation: approval_letter.approval_observation,
    tipoVenda: tipoDaSimulacao(simulation_params),
    pendencias: simulation_params.pendencias_venda,
    pendenciasDetalhe: simulation_params.pendencias_detalhe,
  });

  const handleDownloadPdf = async () => {
    if (!canExportPdf) return;

    // Validate approval_observation (a Venda Direta não tem Carta de Aprovação)
    if (!ehDireta && !approval_letter.approval_observation) {
      toast({
        title: 'Campo obrigatório',
        description: 'O campo "Observação da Aprovação" (Etapa 4) é obrigatório antes de gerar o PDF.',
        variant: 'destructive',
      });
      return;
    }

    try {
      const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
      await generatePaymentFlowPdf(dadosDoPdf(), true);
      toast({
        title: 'PDF gerado com sucesso!',
        description: 'O arquivo foi baixado automaticamente.',
      });
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error generating PDF:', error);
      toast({
        title: 'Erro ao gerar PDF',
        description: 'Não foi possível gerar o PDF. Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const handleSaveSimulation = async () => {
    if (somenteLeitura) {
      toast({
        title: 'Simulação bloqueada',
        description: 'Uma simulação enviada para aprovação ou aprovada não pode ser alterada. Se foi aprovada, duplique-a em Meus Registros para criar uma nova versão.',
        variant: 'destructive',
      });
      return;
    }
    if (!user) {
      toast({
        title: 'Erro',
        description: 'Você precisa estar logado para salvar a simulação.',
        variant: 'destructive',
      });
      return;
    }

    setIsSaving(true);
    try {
      const mainClient = clients.find((c) => c.isMainProponent) || clients[0];
      
      // Ao editar, o autor continua sendo quem criou: se outra pessoa salva a simulação, o criador segue vendo-a.
      // Editar não pode tirar o corretor vinculado: sem escolha nova, mantém o que já estava gravado.
      let autorDaSimulacao = user.id;
      let corretorAnterior: string | null = null;
      if (savedSimulationId) {
        const { data: original } = await supabase.from('simulacoes').select('user_id, corretor_user_id').eq('id', savedSimulationId).maybeSingle();
        autorDaSimulacao = original?.user_id ?? user.id;
        corretorAnterior = original?.corretor_user_id ?? null;
      }
      const simulationData = {
        user_id: autorDaSimulacao,
        corretor_user_id: corretorVinculado(intermediary.corretor_user_id || corretorAnterior, autorDaSimulacao, escopoDeSimulacoes(can)),
        cliente_nome: mainClient?.full_name || 'Sem cliente',
        empreendimento: property.empreendimento_name || empreendimento?.name || null,
        valor_venda: property.sale_value,
        pro_soluto_final: summary.proSolutoReal,
        dados_completos: {
          clients,
          property,
          intermediary,
          approval_letter,
          simulation_params,
          precadastro_id: state.proposal.precadastro_id ?? null,
          summary,
          flow,
          payment_flow_json: flow,
          totalFamilyIncome: totalIncome,
          monthlyIncomeCeiling,
          commitmentPercentage,
          hasResidualBalance: temSaldoEmAberto,
          residualBalance: saldoEmAberto,
          isManualMode: !!manualFlowState?.isManualMode,
        } as any,
      };


      const isUpdating = !!savedSimulationId;
      const payload = {
        ...(savedSimulationId ? { id: savedSimulationId } : {}),
        ...simulationData,
      };

      const { data: persisted, error } = await supabase
        .from('simulacoes')
        .upsert(payload as any)
        .select('id')
        .single();
      if (error) throw error;

      setSavedSimulationId(persisted!.id);
      setPrecadastroSalvo(precadastroAtual);
      clearDraft();
      toast({
        title: isUpdating ? 'Simulação atualizada!' : 'Simulação salva!',
        description: isUpdating
          ? 'Os dados foram atualizados em "Meus Registros".'
          : 'A simulação foi salva em "Meus Registros".',
      });

      // Show "saved" feedback for 3 seconds
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 3000);
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error('Error saving simulation:', error);
      }
      // O banco recusa edição de simulação enviada ou aprovada (42501) com mensagem própria.
      const bloqueadaPeloBanco = (error as any)?.code === '42501';
      toast({
        title: bloqueadaPeloBanco ? 'Simulação bloqueada' : 'Erro ao salvar',
        description: bloqueadaPeloBanco
          ? 'Uma simulação enviada para aprovação ou aprovada não pode ser alterada. Se foi aprovada, duplique-a em Meus Registros para criar uma nova versão.'
          : 'Não foi possível salvar a simulação. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Expose save action to parent via ref
  useEffect(() => {
    if (actionsRef) {
      actionsRef.current = { save: handleSaveSimulation };
    }
    return () => {
      if (actionsRef) actionsRef.current = null;
    };
  });

  const handleEnviarAprovacao = async () => {
    if (!savedSimulationId) {
      toast({ title: 'Salve primeiro', description: 'Salve a simulação antes de enviá-la para aprovação.', variant: 'destructive' });
      return;
    }
    // Confere o que falta antes de enviar, com o motivo na tela (a trava do banco é a última linha).
    const motivo = motivoQueImpedeEnvio({
      clients,
      property,
      intermediary,
      approval_letter,
      simulation_params,
      precadastro_id: state.proposal.precadastro_id,
    });
    if (motivo) {
      toast({ title: 'Não é possível enviar', description: motivo, variant: 'destructive', duration: 6000 });
      return;
    }
    // Se há um ID de pré-cadastro (obrigatório, exceto na Venda Futura), ele precisa estar confirmado no CV e salvo.
    if (temPrecadastro && precadastroNaoVerificado) {
      toast({ title: 'Confirme o pré-cadastro', description: 'Use "Verificar" para confirmar o ID no CV CRM antes de enviar.', variant: 'destructive' });
      return;
    }
    if (temPrecadastro && precadastroPendente) {
      toast({ title: 'Salve antes de enviar', description: 'Salve a simulação com o ID do pré-cadastro antes de enviá-la.', variant: 'destructive' });
      return;
    }
    setIsSendingApproval(true);
    try {
      const { error } = await supabase
        .from('simulacoes')
        // O conjunto completo da transição: limpa o parecer anterior (motivo da rejeição).
        .update(patchEnviarParaAprovacao())
        .eq('id', savedSimulationId);
      if (error) throw error;
      setSentForApproval(true);
      onEnviada?.();
      toast({ title: 'Enviado para aprovação!', description: 'A simulação foi enviada e aguarda revisão.' });
    } catch (erro) {
      toast({ title: 'Erro ao enviar', description: mensagemDoErroDeEnvio(erro), variant: 'destructive', duration: 6000 });
    } finally {
      setIsSendingApproval(false);
    }
  };

  const handleNewSimulation = () => {
    dispatch({ type: 'RESET_PROPOSAL' });
    // Clear autosaved draft so the recovery banner doesn't reappear
    try {
      clearDraft();
    } catch {}
    toast({
      title: 'Nova simulação',
      description: 'Todos os dados foram limpos.',
    });
    // Force full page remount to reset wizard state, completedSteps and local page state
    navigate('/dashboard/nova-simulacao', { state: { resetKey: Date.now() }, replace: true });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <HistoricoAprovacaoDialog
        simulacaoId={historicoAberto ? savedSimulationId : null}
        onClose={() => setHistoricoAberto(false)}
      />
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-foreground">Resumo da Proposta</h2>
          <p className="text-muted-foreground mt-1">
            Revise todos os dados antes de gerar o documento
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Button variant="outline" onClick={handlePresentationMode} className="gap-2">
            {isPresentationMode ? (
              <>
                <EyeOff className="h-4 w-4" />
                Sair Apresentação
              </>
            ) : (
              <>
                <Eye className="h-4 w-4" />
                Modo Apresentação
              </>
            )}
          </Button>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <div>
                  <Button variant="outline" onClick={handleDownloadPdf} className="gap-2" disabled={!canExportPdf}>
                    <Download className="h-4 w-4" />
                    Prévia (marca d'água)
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
          {savedSimulationId && can('simulacoes.ver_historico') && (
            <Button variant="outline" className="gap-2" onClick={() => setHistoricoAberto(true)}>
              <History className="h-4 w-4" />
              Histórico
            </Button>
          )}
          {!sentForApproval && (
            <div className="flex items-center gap-2">
              <Input
                value={state.proposal.precadastro_id ?? ''}
                onChange={(e) => dispatch({ type: 'SET_PRECADASTRO', payload: e.target.value })}
                placeholder="ID do pré-cadastro (CV CRM)"
                aria-label="ID do pré-cadastro"
                disabled={somenteLeitura}
                className="h-10 w-56"
              />
              <Button
                variant="outline"
                className="h-10"
                disabled={somenteLeitura || !precadastroAtual || verificandoPrecadastro || !precadastroNaoVerificado}
                onClick={async () => {
                  const resultado = await lookupById(precadastroAtual);
                  if (resultado) setPrecadastroVerificado(precadastroAtual);
                }}
              >
                {verificandoPrecadastro ? 'Verificando...' : precadastroNaoVerificado ? 'Verificar' : 'Verificado'}
              </Button>
              {precadastroNaoVerificado && statusPrecadastro === 'unauthorized' && (
                <span className="text-xs text-destructive">Este pré-cadastro pertence a outro corretor.</span>
              )}
              {precadastroNaoVerificado && statusPrecadastro === 'not_found' && (
                <span className="text-xs text-destructive">ID não encontrado no CV CRM.</span>
              )}
              {precadastroNaoVerificado && statusPrecadastro === 'error' && (
                <span className="text-xs text-destructive">Erro ao consultar o CV CRM.</span>
              )}
            </div>
          )}
          {sentForApproval ? (
            <Button
              variant="default"
              className="gap-2 bg-emerald-600 text-white cursor-default opacity-90"
              disabled
            >
              <CheckCircle2 className="h-4 w-4" />
              Enviado para Aprovação
            </Button>
          ) : somenteLeitura ? null : (
            <Button
              variant="default"
              className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
              disabled={isSendingApproval || !savedSimulationId || (temPrecadastro && (precadastroPendente || precadastroNaoVerificado))}
              onClick={handleEnviarAprovacao}
              title={!savedSimulationId ? 'Salve a simulação antes de enviar para aprovação' : ''}
            >
              {isSendingApproval ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Enviar para Aprovação
            </Button>
          )}
        </div>
      </div>

      {tipoDaSimulacao(simulation_params) === 'futura' && (
        <PendenciasDetalhe
          pendencias={simulation_params.pendencias_venda ?? []}
          detalhe={simulation_params.pendencias_detalhe}
          somenteLeitura={somenteLeitura || sentForApproval}
          onChange={(detalhe) => dispatch({ type: 'UPDATE_SIMULATION_PARAMS', payload: { ...simulation_params, pendencias_detalhe: detalhe } })}
        />
      )}

      {/* Resumo Financeiro - 5 campos específicos */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="stat-card-primary">
          <p className="text-xs text-muted-foreground">Valor de Venda</p>
          <p className="text-lg font-bold">{formatCurrency(property.sale_value)}</p>
        </Card>
        <Card className="stat-card">
          <p className="text-xs text-muted-foreground">Entrada</p>
          <p className="text-lg font-bold">
            {formatCurrency(
              Math.max(0, property.sale_value - approval_letter.financed_value - approval_letter.subsidy - approval_letter.fgts - (simulation_params.discount || 0))
            )}
          </p>
          <p className="text-[10px] text-muted-foreground mt-1">
            {ehDireta ? 'Venda - Desc.' : 'Venda - Financ. - Subsídio - FGTS - Desc.'}
          </p>
        </Card>
        <Card className="stat-card">
          <p className="text-xs text-muted-foreground">Ato</p>
          <p className="text-lg font-bold">{formatCurrency(simulation_params.entry_ato || 0)}</p>
        </Card>
        <Card className="stat-card">
          <p className="text-xs text-muted-foreground">Valor de Documentação</p>
          <p className="text-lg font-bold">{formatCurrency(summary.documentationCost)}</p>
        </Card>
        <Card className="stat-card-primary">
          <p className="text-xs text-muted-foreground">{ehDireta ? 'Saldo com a construtora' : 'Pró Soluto Real'}</p>
          <p className="text-lg font-bold text-primary">{formatCurrency(summary.proSolutoReal)}</p>
          <p className="text-[10px] text-muted-foreground mt-1">Entrada + Doc. - Ato</p>
        </Card>
      </div>

      {/* Payment Flow Table in Presentation Mode */}
      {isPresentationMode && (
        <Card>
          <CardHeader>
            <CardTitle>Fluxo de Pagamento Mês a Mês</CardTitle>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[400px] rounded-md border">
              <table className="table-flow">
                <thead className="sticky top-0 z-10" style={{ backgroundColor: '#034D98' }}>
                  <tr>
                     <th className="text-center text-white font-bold">Mês</th>
                     <th className="text-center text-white font-bold">Data</th>
                     <th className="text-center text-white font-bold">Entrada</th>
                     {!ehDireta && <th className="text-center text-white font-bold">Previsão de Tx de Obra</th>}
                     <th className="text-right text-white font-bold">{ehDireta ? 'Total' : 'Total Comprometido'}</th>
                     <th className="text-center text-white font-bold">Obs.</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let lastYear = '';
                    const yearTotals: Record<string, { proSoluto: number; taxaObra: number; total: number }> = {};
                    let grandProSoluto = 0;
                    let grandTaxaObra = 0;
                    let grandTotal = 0;

                    const visibleRows = flow.filter((row: any) => {
                      const financingVal = row.financingInstallment ?? 0;
                      return row.proSolutoPayment > 0 || row.constructionFee > 0 || financingVal > 0;
                    });

                    visibleRows.forEach((row: any) => {
                      const dateObj = new Date(row.date + 'T12:00:00');
                      const yearStr = dateObj.getFullYear().toString();
                      if (!yearTotals[yearStr]) yearTotals[yearStr] = { proSoluto: 0, taxaObra: 0, total: 0 };
                      // Entrada sempre mostra o pró-soluto do mês; a prestação de
                      // financiamento ocupa a coluna Taxa de Obra, sem esconder o pró-soluto.
                      const displayProSoluto = row.proSolutoPayment;
                      const displayTaxaObra = row.isFinancingInstallmentMonth ? (row.financingInstallment ?? 0) : row.constructionFee;
                      const totalValue = displayProSoluto + displayTaxaObra;
                      yearTotals[yearStr].proSoluto += displayProSoluto;
                      yearTotals[yearStr].taxaObra += displayTaxaObra;
                      yearTotals[yearStr].total += totalValue;
                      grandProSoluto += displayProSoluto;
                      grandTaxaObra += displayTaxaObra;
                      grandTotal += totalValue;
                    });

                    const elements: React.ReactNode[] = [];

                    visibleRows.forEach((row: any) => {
                      const dateObj = new Date(row.date + 'T12:00:00');
                      const yearStr = dateObj.getFullYear().toString();

                      if (yearStr !== lastYear) {
                        lastYear = yearStr;
                         elements.push(
                            <tr key={`year-${yearStr}`}>
                             <td className="py-1 px-2">
                               <span className="inline-block px-3 py-1 rounded text-white font-bold text-sm" style={{ backgroundColor: '#034D98' }}>{yearStr}</span>
                             </td>
                             <td></td><td></td><td></td><td></td>{!ehDireta && <td></td>}
                           </tr>
                         );
                      }

                      // Entrada sempre mostra o pró-soluto do mês; a prestação de
                      // financiamento ocupa a coluna Taxa de Obra, sem esconder o pró-soluto.
                      const displayProSoluto = row.proSolutoPayment;
                      const displayTaxaObra = row.isFinancingInstallmentMonth ? (row.financingInstallment ?? 0) : row.constructionFee;
                      const totalValue = displayProSoluto + displayTaxaObra;
                      let obsText = row.isFinancingInstallmentMonth ? 'Prestação de financiamento' : '';

                      elements.push(
                        <tr
                          key={row.month}
                          style={row.isFinancingInstallmentMonth ? { backgroundColor: '#DBEAFE' } : undefined}
                        >
                          <td className="font-mono text-center">{row.month}</td>
                          <td className="font-mono text-sm text-center">
                            {new Date(row.date).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="text-center font-mono">
                            {displayProSoluto > 0 ? formatCurrency(displayProSoluto) : '—'}
                          </td>
                          {!ehDireta && (
                          <td className="text-center font-mono">
                            {displayTaxaObra > 0 ? formatCurrency(displayTaxaObra) : '—'}
                          </td>
                          )}
                          <td className="text-right font-mono font-bold">
                            {formatCurrency(totalValue)}
                          </td>
                          <td className="text-center text-xs text-muted-foreground">
                            {obsText || '—'}
                          </td>
                        </tr>
                      );
                    });


                    return elements;
                  })()}
                </tbody>
              </table>
            </ScrollArea>
          </CardContent>
        </Card>
      )}

      {!isPresentationMode && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Clients Summary */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Users className="h-5 w-5 text-primary" />
                Proponentes ({clients.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {clients.map((client, index) => (
                <div key={index} className="flex items-center justify-between py-2 border-b last:border-0">
                  <div>
                    <p className="font-medium">
                      {client.full_name}
                      {client.isMainProponent && (
                        <Badge variant="secondary" className="ml-2 text-xs">
                          Principal
                        </Badge>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">{client.cpf}</p>
                  </div>
                  <p className="font-mono">{formatCurrency(client.monthly_income)}</p>
                </div>
              ))}
              <div className="flex items-center justify-between pt-2 font-semibold">
                <span>Renda Familiar Total</span>
                <span>{formatCurrency(totalIncome)}</span>
              </div>
            </CardContent>
          </Card>

          {/* Property Summary */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Building className="h-5 w-5 text-primary" />
                Imóvel
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <p className="font-medium text-lg">{property.empreendimento_name || empreendimento?.name || 'Não informado'}</p>
                {property.address && <p className="text-sm text-muted-foreground">{property.address}</p>}
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-2 text-sm">
                {property.block && (
                  <div>
                    <span className="text-muted-foreground">Bloco:</span> {property.block}
                  </div>
                )}
                {property.unit && (
                  <div>
                    <span className="text-muted-foreground">Unidade:</span> {property.unit}
                  </div>
                )}
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Valor de Venda</span>
                <span className="font-bold text-lg">{formatCurrency(property.sale_value)}</span>
              </div>
            </CardContent>
          </Card>

          {/* Approval Letter Summary (a Venda Direta não tem Carta de Aprovação) */}
          {!ehDireta && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-primary" />
                Carta de Aprovação
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Banco</span>
                <span>{approval_letter.bank}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Sistema</span>
                <span>{approval_letter.amortization_system}</span>
              </div>
              <Separator />
              <div className="flex justify-between">
                <span className="text-muted-foreground">Valor Aprovado</span>
                <span className="font-mono">{formatCurrency(approval_letter.approved_value)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Financiado</span>
                <span className="font-mono">{formatCurrency(approval_letter.financed_value)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Primeira Prestação</span>
                <span className="font-mono">{formatCurrency(approval_letter.first_installment)}</span>
              </div>
            </CardContent>
          </Card>
          )}

          {/* Financial Summary */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-primary" />
                Resumo Financeiro
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between">
              <span className="text-muted-foreground">Valor Final de Venda</span>
              <span className="font-mono font-bold text-primary">{formatCurrency(Math.max(0, property.sale_value - (simulation_params.discount || 0)))}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{ehDireta ? 'Saldo parcelado com a construtora' : 'Pró-Soluto Real'}</span>
                <span className="font-mono font-bold">{formatCurrency(summary.proSolutoReal)}</span>
              </div>
              {!ehDireta && (
                <>
                  <Separator />
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Teto Mensal Ideal ({commitmentPercentage}%)</span>
                    <span className="font-mono">{formatCurrency(monthlyIncomeCeiling)}</span>
                  </div>
                </>
              )}
              {temSaldoEmAberto && (
                <div className="flex justify-between text-destructive">
                  <span>Saldo a distribuir</span>
                  <span className="font-mono font-bold">{formatCurrency(saldoEmAberto)}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Assinatura eletrônica: só com a simulação aprovada e salva */}
      {assinaturaDisponivel && statusSalvo === 'aprovada' && savedSimulationId && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div>
              <div className="font-bold text-[#0d1b33]">Assinatura eletrônica</div>
              <div className="text-sm text-muted-foreground">
                Envie a intenção para os clientes assinarem por e-mail e acompanhe o andamento.
              </div>
              {assinaturaDoCartao && (
                <EtiquetaAssinatura assinatura={assinaturaDoCartao} onClick={() => setAssinaturaCartaoAberto(true)} />
              )}
            </div>
            {!somenteLeitura && (
              <Button onClick={() => setAssinaturaCartaoAberto(true)}>
                {acaoDeAssinatura(assinaturaDoCartao) === 'enviar' ? 'Enviar para assinatura' : 'Acompanhar assinatura'}
              </Button>
            )}
          </CardContent>
          <AssinaturaDialog
            aberto={assinaturaCartaoAberto}
            onFechar={() => setAssinaturaCartaoAberto(false)}
            simulacaoId={savedSimulationId}
            clienteNome={mainClient?.full_name || ''}
            empreendimento={property.empreendimento_name || ''}
            unidade={[property.block, property.unit].filter(Boolean).join(' / ')}
            tipoVenda={tipoDaSimulacao(simulation_params)}
            clientes={clients}
            assinatura={assinaturaDoCartao}
            podeEnviar={!somenteLeitura}
            onAtualizada={setAssinaturaDoCartao}
            gerarPdf={async () => {
              const { gerarPdfIntencaoBase64 } = await import('@/lib/pdfGenerator');
              return gerarPdfIntencaoBase64(dadosDoPdf());
            }}
          />
        </Card>
      )}

      {/* Disclaimers */}
      <Card className="bg-muted/50">
        <CardContent className="py-4 space-y-2">
          {ehDireta ? (
            <p className="text-sm text-muted-foreground">
              ⚠️ <strong>Valores estimativos</strong> - sujeitos às condições do contrato definitivo.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                ⚠️ <strong>Valores estimativos</strong> - sujeitos à aprovação e medições da Caixa.
              </p>
              <p className="text-sm text-muted-foreground">
                ⚠️ <strong>Taxa de evolução de obra</strong> - varia conforme liberação do banco.
              </p>
            </>
          )}
          <p className="text-sm text-muted-foreground">
            ⚠️ <strong>Este documento não possui vínculo contratual</strong> - trata-se apenas de uma 
            intenção/proposta de compra para fins de simulação.
          </p>
        </CardContent>
      </Card>

      {/* Save action is handled by the WizardNavigation "Salvar" button via actionsRef */}
    </div>
  );
}
