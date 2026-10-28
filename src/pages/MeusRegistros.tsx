import { SimulacaoAcoesDialog } from '@/components/simulacoes/SimulacaoAcoesDialog';
import { CancelarSimulacaoDialog, type AlvoCancelamento } from '@/components/simulacoes/CancelarSimulacaoDialog';
import { podeCancelarSimulacao } from '@/lib/cancelarSimulacao';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { escopoDeSimulacoes } from '@/lib/permissoes';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Loader2, Eye, FileText, PlusCircle, Trash2, PenLine, Copy, FileDown, Search, DollarSign, CheckCircle2, XCircle, Filter, FilterX, Building, Map, Send, History } from 'lucide-react';
import { HistoricoAprovacaoDialog } from '@/components/simulacoes/HistoricoAprovacaoDialog';
import { DuplicarSimulacaoDialog } from '@/components/simulacoes/DuplicarSimulacaoDialog';
import { format } from 'date-fns';
import { calculateTotalFamilyIncome } from '@/lib/calculations';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { patchAprovar, patchRejeitar, patchEnviarParaAprovacao } from '@/lib/simulacaoStatus';
import {
  FILTROS_VAZIOS, ROTULO_STATUS, contarFiltrosAtivos, filtrarRegistros,
  type FiltrosRegistros, type StatusFiltro,
} from '@/lib/filtrosRegistros';

interface SimulacaoRecord {
  id: string;
  created_at: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  dados_completos: any;
  /** false: a lista trouxe só parte de dados_completos (ver COLUNAS_DA_LISTA). */
  completo: boolean;
  status: string;
  motivo_rejeicao: string | null;
  aprovado_por: string | null;
  aprovado_em: string | null;
  user_id: string;
}

/**
 * A lista não traz dados_completos inteiro — o fluxo mês a mês e o resumo pesam
 * dezenas de KB por simulação, e essa consulta era a mais cara do banco. Só vem
 * o que a tabela e os filtros usam (clientes, imóvel e imobiliária); o restante
 * é buscado ao abrir, baixar o PDF ou duplicar (comDadosCompletos).
 */
const COLUNAS_DA_LISTA =
  'id, created_at, cliente_nome, empreendimento, valor_venda, pro_soluto_final, status, motivo_rejeicao, aprovado_por, aprovado_em, user_id, ' +
  'clientes:dados_completos->clients, imovel:dados_completos->property, imobiliaria:dados_completos->intermediary->>imobiliaria_name';

function registroDaLista({ clientes, imovel, imobiliaria, ...s }: any): SimulacaoRecord {
  // Simulação salva sempre tem clientes e imóvel; sem os dois, não há dados_completos.
  const temDados = clientes != null || imovel != null;
  return {
    ...s,
    dados_completos: temDados
      ? { clients: clientes ?? [], property: imovel ?? {}, intermediary: { imobiliaria_name: imobiliaria ?? undefined } }
      : null,
    completo: false,
  };
}

const avatarPalette = [
  'bg-primary/10 text-primary',
  'bg-amber-100 text-amber-700',
  'bg-emerald-100 text-emerald-700',
  'bg-blue-100 text-blue-700',
  'bg-purple-100 text-purple-700',
];

const formatCompact = (value: number): string => {
  if (value >= 1_000_000) return `R$ ${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (value >= 1_000) return `R$ ${(value / 1_000).toFixed(0)}K`;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
};

const getInitials = (name: string) =>
  name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();

const MeusRegistros = () => {
  const { user, can, podeAprovar, isLoading: isAuthLoading } = useAuth();
  const canCreateSimulation = can('simulacoes.criar_livre');
  const escopo = escopoDeSimulacoes(can);
  // Quem enxerga simulações de outras pessoas precisa saber de quem é cada uma.
  const veEquipe = escopo !== 'proprias';
  const navigate = useNavigate();
  const { toast } = useToast();
  const [simulacoes, setSimulacoes] = useState<SimulacaoRecord[]>([]);
  const [corretorNames, setCorretorNames] = useState<Record<string, string>>({});
  const [corretorImob, setCorretorImob] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [historicoTarget, setHistoricoTarget] = useState<string | null>(null);
  const [duplicarTarget, setDuplicarTarget] = useState<SimulacaoRecord | null>(null);
  const [approveTarget, setApproveTarget] = useState<string | null>(null);
  const [cancelarTarget, setCancelarTarget] = useState<AlvoCancelamento | null>(null);
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState('');
  const [rejectLoading, setRejectLoading] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosRegistros>(FILTROS_VAZIOS);
  const atualizarFiltros = (parcial: Partial<FiltrosRegistros>) => setFiltros((anterior) => ({ ...anterior, ...parcial }));
  // Descarta respostas de requisições antigas (o papel do usuário carrega de forma
  // assíncrona e dispara um segundo fetch; sem isso a resposta antiga pode chegar por último)
  const requestSeq = useRef(0);

  /**
   * Ids dos usuários cujas simulações o gerente pode ver: ele mesmo + corretores do seu time.
   *
   * O time vem do CVCRM (`profiles.cvcrm_idtime`), que é a fonte da verdade — o mesmo
   * critério usado na autorização de pré-cadastro. As tabelas locais `teams`/`team_members`
   * não são mais consultadas.
   *
   * Gerente sem time atribuído vê apenas as próprias simulações: na dúvida sobre a qual
   * time alguém pertence, não se amplia o acesso a dado pessoal de cliente.
   */
  const fetchTeamUserIds = useCallback(async (gerenteId: string): Promise<string[]> => {
    const { data: eu } = await supabase
      .from('profiles')
      .select('cvcrm_idtime')
      .eq('user_id', gerenteId)
      .maybeSingle();

    const idtime = eu?.cvcrm_idtime;
    if (!idtime) return [gerenteId];

    const { data: membros } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('cvcrm_idtime', idtime);

    const ids = (membros ?? []).map((m) => m.user_id).filter(Boolean);
    return [...new Set([gerenteId, ...ids])];
  }, []);

  const fetchSimulacoes = useCallback(async () => {
    if (!user) return;
    const seq = ++requestSeq.current;
    try {
      let query = supabase
        .from('simulacoes')
        .select(COLUNAS_DA_LISTA)
        .order('created_at', { ascending: false });

      if (escopo === 'todas') {
        // Perfil que vê todas as simulações
      } else if (escopo === 'time') {
        // As próprias e as dos corretores vinculados ao mesmo time
        const allowedIds = await fetchTeamUserIds(user.id);
        if (seq !== requestSeq.current) return;
        query = query.in('user_id', allowedIds);
      } else {
        // Corretor vê apenas as suas
        query = query.eq('user_id', user.id);
      }

      const { data: linhas, error } = await query;
      if (seq !== requestSeq.current) return; // resposta obsoleta — ignora
      if (error) throw error;
      const data = (linhas ?? []).map(registroDaLista);
      setSimulacoes(data);

      // Busca nomes dos corretores e imobiliárias (apenas para gerente/admin)
      if (veEquipe && data && data.length > 0) {
        const uniqueUserIds = [...new Set(data.map((s: any) => s.user_id).filter(Boolean))];
        if (uniqueUserIds.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('user_id, full_name')
            .in('user_id', uniqueUserIds);
          if (seq !== requestSeq.current) return;
          if (profiles) {
            const nameMap: Record<string, string> = {};
            profiles.forEach((p: any) => { nameMap[p.user_id] = p.full_name || '—'; });
            setCorretorNames(nameMap);
          }
        }
        // Imobiliária vem diretamente do campo intermediary da simulação
        const imobMap: Record<string, string> = {};
        data.forEach((s: any) => {
          const nome = s.dados_completos?.intermediary?.imobiliaria_name;
          if (s.id && nome) imobMap[s.id] = nome;
        });
        setCorretorImob(imobMap);
      }
    } catch (error) {
      if (seq !== requestSeq.current) return;
      if (import.meta.env.DEV) console.error('Error fetching simulacoes:', error);
      toast({ title: 'Erro ao carregar', description: 'Não foi possível carregar suas simulações.', variant: 'destructive' });
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  }, [user, escopo, veEquipe, fetchTeamUserIds, toast]);

  useEffect(() => {
    // Só busca depois que o papel do usuário terminou de carregar,
    // senão a primeira consulta sai com o papel padrão (corretor)
    if (user && !isAuthLoading) fetchSimulacoes();
  }, [user, isAuthLoading, fetchSimulacoes]);

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.from('simulacoes').delete().eq('id', id);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== id));
      toast({ title: 'Simulação excluída', description: 'A simulação foi removida com sucesso.' });
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error deleting simulacao:', error);
      toast({ title: 'Erro ao excluir', description: 'Não foi possível excluir a simulação.', variant: 'destructive' });
    }
  };

  const hasManualAdjustment = (simulacao: SimulacaoRecord) => {
    const snapshot = simulacao.dados_completos;
    if (!snapshot || !Array.isArray(snapshot.flow) || snapshot.flow.length === 0) return false;
    if (snapshot.isManualMode) return true;
    return snapshot.flow.some((row: any) =>
      row?.manualProSoluto !== undefined ||
      row?.manualConstructionFee !== undefined ||
      (typeof row?.manualNotes === 'string' && row.manualNotes.trim().length > 0)
    );
  };

  /** A simulação com dados_completos inteiro: busca no banco na primeira vez e guarda na lista. */
  const comDadosCompletos = async (s: SimulacaoRecord): Promise<SimulacaoRecord | null> => {
    if (s.completo) return s;
    if (!s.dados_completos) return null;
    const { data, error } = await supabase.from('simulacoes').select('dados_completos').eq('id', s.id).single();
    if (error || !data?.dados_completos) return null;
    const completa: SimulacaoRecord = { ...s, dados_completos: data.dados_completos, completo: true };
    setSimulacoes((prev) => prev.map((x) => (x.id === s.id ? completa : x)));
    return completa;
  };

  const handleViewDetails = async (registro: SimulacaoRecord) => {
    const simulacao = await comDadosCompletos(registro);
    if (!simulacao) {
      toast({ title: 'Dados indisponíveis', description: 'Esta simulação não possui dados completos para visualização.', variant: 'destructive' });
      return;
    }
    const hasManualFlow = hasManualAdjustment(simulacao);
    const loadSimulation = {
      ...simulacao.dados_completos,
      isManualMode: hasManualFlow,
      flow: hasManualFlow ? simulacao.dados_completos.flow : (simulacao.dados_completos.flow ?? []),
    };
    navigate('/dashboard/nova-simulacao', { state: { loadSimulation, simulationId: simulacao.id } });
  };

  const buildPdfData = (simulacao: SimulacaoRecord) => {
    const d = simulacao.dados_completos;
    if (!d) return null;
    return {
      clients: d.clients || [],
      property: d.property || {},
      intermediary: d.intermediary || {},
      summary: d.summary || {},
      flow: d.flow || [],
      simulationDate: d.simulation_params?.simulation_start_date || '',
      amortizationSystem: d.approval_letter?.amortization_system,
      constructionMonths: d.simulation_params?.construction_months || 24,
      monthlyIncomeCeiling: d.monthlyIncomeCeiling || 0,
      commitmentPercentage: d.commitmentPercentage || 30,
      totalFamilyIncome: d.totalFamilyIncome || d.totalIncome || calculateTotalFamilyIncome(d.clients || []),
      hasResidualBalance: d.hasResidualBalance || false,
      residualBalance: d.residualBalance || 0,
      hasGuarantor: d.simulation_params?.has_guarantor || false,
      guarantorName: d.simulation_params?.guarantor_name || '',
      guarantorEmail: d.simulation_params?.guarantor_email || '',
      modalidade: d.simulation_params?.modalidade || '',
      simulationId: simulacao.id,
    };
  };

  const handleDownloadPdf = async (registro: SimulacaoRecord, isWatermark = false) => {
    const simulacao = await comDadosCompletos(registro);
    const pdfData = simulacao ? buildPdfData(simulacao) : null;
    if (!pdfData) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      // Import dinâmico: MeusRegistros é a primeira tela depois do login para
      // todo usuário, então jsPDF (e o que ele arrasta) só é buscado quando
      // alguém de fato clica em baixar — não no primeiro acesso ao sistema.
      const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
      await generatePaymentFlowPdf(pdfData, isWatermark);
    } catch {
      toast({ title: 'Erro ao gerar PDF', description: 'Não foi possível gerar o PDF desta simulação.', variant: 'destructive', duration: 5000 });
    }
  };

  const handleEnviarAprovacao = async (simulacao: SimulacaoRecord) => {
    try {
      const patch = patchEnviarParaAprovacao();
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', simulacao.id);
      if (error) throw error;
      setSimulacoes((prev) => prev.map((s) => s.id === simulacao.id ? { ...s, ...patch } : s));
      toast({ title: 'Enviado para aprovação', description: 'A simulação foi enviada para aprovação.' });
    } catch {
      toast({ title: 'Erro', description: 'Não foi possível enviar para aprovação.', variant: 'destructive', duration: 5000 });
    }
  };

  const handleAprovar = async (id: string) => {
    if (!user) {
      toast({ title: 'Sessão expirada', description: 'Entre novamente para aprovar.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      const patch = patchAprovar(user.id);
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', id);
      if (error) throw error;
      setSimulacoes((prev) => prev.map((s) => s.id === id ? { ...s, ...patch } : s));
      toast({ title: 'Simulação aprovada', description: 'O PDF oficial já pode ser gerado.' });
    } catch {
      toast({ title: 'Erro ao aprovar', description: 'Não foi possível aprovar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setApproveTarget(null);
    }
  };

  const handleRejeitar = async () => {
    if (!rejectTarget) return;
    if (!motivoRejeicao.trim()) {
      toast({ title: 'Motivo obrigatório', description: 'Informe o motivo da rejeição.', variant: 'destructive', duration: 5000 });
      return;
    }
    setRejectLoading(true);
    try {
      const patch = patchRejeitar(motivoRejeicao.trim());
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', rejectTarget);
      if (error) throw error;
      setSimulacoes((prev) => prev.map((s) => s.id === rejectTarget ? { ...s, ...patch } : s));
      toast({ title: 'Simulação rejeitada', description: 'O motivo foi registrado.' });
    } catch {
      toast({ title: 'Erro ao rejeitar', description: 'Não foi possível rejeitar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setRejectLoading(false);
      setRejectTarget(null);
      setMotivoRejeicao('');
    }
  };

  // Duplicar abre a cópia no simulador (com os dados atualizados do pré-cadastro,
  // ver DuplicarSimulacaoDialog); ela só é gravada quando o usuário salvar.
  const handleDuplicate = async (registro: SimulacaoRecord) => {
    const simulacao = await comDadosCompletos(registro);
    if (!simulacao) {
      toast({ title: 'Não é possível duplicar', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    setDuplicarTarget(simulacao);
  };

  const formatCurrencyValue = (value: number | null) => {
    if (!value) return '-';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const filtered = filtrarRegistros(simulacoes, filtros, {
    nomeCorretor: corretorNames,
    imobiliariaPorSimulacao: corretorImob,
  });
  const filtrosAtivos = contarFiltrosAtivos(filtros);

  const empreendimentosUnicos = [...new Set(simulacoes.map(s => s.empreendimento).filter(Boolean))] as string[];
  // Corretor e imobiliária só fazem sentido para quem vê simulações de outras pessoas.
  const corretoresUnicos = [...new Set(simulacoes.map(s => s.user_id))]
    .map((id) => ({ id, nome: corretorNames[id] || '—' }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const imobiliariasUnicas = [...new Set(Object.values(corretorImob))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  // Metrics
  const totalVolume = simulacoes.reduce((s, sim) => s + (sim.valor_venda || 0), 0);
  const withPdf = simulacoes.filter(s => s.dados_completos != null).length;
  const withPdfPct = simulacoes.length > 0 ? Math.round((withPdf / simulacoes.length) * 100) : 0;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Meus Registros</h1>
          <p className="text-muted-foreground text-sm">Gerencie e acompanhe suas simulações de pagamento</p>
        </div>
        {canCreateSimulation && (
          <Button onClick={() => navigate('/dashboard/nova-simulacao')}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Nova Simulação
          </Button>
        )}
      </div>

      {simulacoes.length === 0 ? (
        /* Empty state */
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 py-20 px-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 mb-5">
            <FileText className="h-7 w-7 text-primary" />
          </div>
          <div className="space-y-2 max-w-md">
            <h3 className="font-semibold text-lg text-foreground">Nenhuma simulação encontrada</h3>
            <p className="text-muted-foreground text-sm">
              Você ainda não criou nenhuma simulação. Comece agora e gere sua primeira proposta de pagamento MCMV.
            </p>
          </div>
          {canCreateSimulation ? (
            <Button className="mt-6" onClick={() => navigate('/dashboard/nova-simulacao')}>
              <PlusCircle className="mr-2 h-4 w-4" />
              Criar Primeira Simulação
            </Button>
          ) : (
            <Button className="mt-6" variant="outline" onClick={() => navigate('/dashboard/mapa-disponibilidade')}>
              <Map className="mr-2 h-4 w-4" />
              Ir para o Mapa
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="stat-card">
              <div className="stat-card-icon bg-primary/[0.08] text-primary">
                <FileText className="h-[18px] w-[18px]" />
              </div>
              <span className="text-2xl font-bold text-foreground">{simulacoes.length}</span>
              <span className="text-xs text-muted-foreground">Total de simulações</span>
              {filtered.length !== simulacoes.length && (
                <span className="stat-card-delta text-primary">{filtered.length} exibidas</span>
              )}
            </div>

            <div className="stat-card">
              <div className="stat-card-icon bg-accent/[0.15] text-amber-600">
                <DollarSign className="h-[18px] w-[18px]" />
              </div>
              <span className="text-2xl font-bold text-foreground">{formatCompact(totalVolume)}</span>
              <span className="text-xs text-muted-foreground">Volume simulado</span>
            </div>

            <div className="stat-card">
              <div className="stat-card-icon bg-success/10 text-success">
                <CheckCircle2 className="h-[18px] w-[18px]" />
              </div>
              <span className="text-2xl font-bold text-foreground">{withPdf}</span>
              <span className="text-xs text-muted-foreground">Com PDF disponível</span>
              <span className="stat-card-delta text-success">{withPdfPct}% do total</span>
            </div>

          </div>

          {/* Table container */}
          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            {/* Table header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-5 border-b">
              <div>
                <h2 className="text-lg font-semibold text-foreground">Simulações</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {filtered.length} de {simulacoes.length}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder={veEquipe ? 'Buscar por cliente, CPF, unidade ou corretor...' : 'Buscar por cliente, CPF ou unidade...'}
                    value={filtros.busca}
                    onChange={(e) => atualizarFiltros({ busca: e.target.value })}
                    className="pl-9 w-full sm:w-[320px]"
                  />
                </div>
                <Select value={filtros.empreendimento} onValueChange={(v) => atualizarFiltros({ empreendimento: v })}>
                  <SelectTrigger className="w-full sm:w-[200px]">
                    <div className="flex items-center gap-2">
                      <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                      <SelectValue placeholder="Empreendimento" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os empreendimentos</SelectItem>
                    {empreendimentosUnicos.map(emp => (
                      <SelectItem key={emp} value={emp}>{emp}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Mais filtros */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 px-5 py-4 border-b bg-muted/20">
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Status</label>
                <Select value={filtros.status} onValueChange={(v) => atualizarFiltros({ status: v as StatusFiltro })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os status</SelectItem>
                    {(Object.keys(ROTULO_STATUS) as Exclude<StatusFiltro, 'todos'>[]).map((st) => (
                      <SelectItem key={st} value={st}>{ROTULO_STATUS[st]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Criada entre</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    aria-label="Criada a partir de"
                    value={filtros.de}
                    max={filtros.ate || undefined}
                    onChange={(e) => atualizarFiltros({ de: e.target.value })}
                  />
                  <span className="text-xs text-muted-foreground">e</span>
                  <Input
                    type="date"
                    aria-label="Criada até"
                    value={filtros.ate}
                    min={filtros.de || undefined}
                    onChange={(e) => atualizarFiltros({ ate: e.target.value })}
                  />
                </div>
              </div>

              {veEquipe && (
                <div className="space-y-1">
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Corretor</label>
                  <Select value={filtros.corretor} onValueChange={(v) => atualizarFiltros({ corretor: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todos os corretores</SelectItem>
                      {corretoresUnicos.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {veEquipe && (
                <div className="space-y-1">
                  <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Imobiliária</label>
                  <Select value={filtros.imobiliaria} onValueChange={(v) => atualizarFiltros({ imobiliaria: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="todos">Todas as imobiliárias</SelectItem>
                      {imobiliariasUnicas.map((nome) => (
                        <SelectItem key={nome} value={nome}>{nome}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Valor de venda (R$)</label>
                <div className="flex items-center gap-2">
                  <Input
                    inputMode="decimal"
                    placeholder="mínimo"
                    aria-label="Valor de venda mínimo"
                    value={filtros.valorMin}
                    onChange={(e) => atualizarFiltros({ valorMin: e.target.value })}
                  />
                  <span className="text-xs text-muted-foreground">a</span>
                  <Input
                    inputMode="decimal"
                    placeholder="máximo"
                    aria-label="Valor de venda máximo"
                    value={filtros.valorMax}
                    onChange={(e) => atualizarFiltros({ valorMax: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex items-end">
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5"
                  disabled={filtrosAtivos === 0}
                  onClick={() => setFiltros(FILTROS_VAZIOS)}
                >
                  <FilterX className="h-4 w-4" />
                  Limpar filtros{filtrosAtivos > 0 ? ` (${filtrosAtivos})` : ''}
                </Button>
              </div>
            </div>

            {/* Table */}
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Cliente</TableHead>
                  {veEquipe && (
                    <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Corretor</TableHead>
                  )}
                  {veEquipe && (
                    <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Imobiliária</TableHead>
                  )}
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Empreendimento</TableHead>
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-right">Valor de Venda</TableHead>
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-right">Pró-Soluto</TableHead>
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Status</TableHead>
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">Data</TableHead>
                  <TableHead className="font-semibold text-xs uppercase tracking-wider text-muted-foreground text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={veEquipe ? 9 : 7} className="py-12 text-center text-sm text-muted-foreground">
                      Nenhuma simulação encontrada com esses filtros.
                      <Button variant="link" size="sm" onClick={() => setFiltros(FILTROS_VAZIOS)}>Limpar filtros</Button>
                    </TableCell>
                  </TableRow>
                )}
                {filtered.map((simulacao, index) => {
                  const isManual = hasManualAdjustment(simulacao);
                  const initials = getInitials(simulacao.cliente_nome);
                  const colorClass = avatarPalette[index % 5];

                  return (
                    <TableRow key={simulacao.id} className="group hover:bg-muted/30">
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${colorClass}`}>
                            {initials}
                          </div>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-foreground text-sm">{simulacao.cliente_nome}</span>
                              {isManual && (
                                <Badge variant="secondary" className="gap-1 text-[10px] px-1.5 py-0">
                                  <PenLine className="h-2.5 w-2.5" />
                                  Manual
                                </Badge>
                              )}
                            </div>
                            <span className="text-[11px] text-muted-foreground">
                              #{String(simulacoes.length - index).padStart(4, '0')}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      {veEquipe && (
                        <TableCell>
                          <span className="text-sm text-foreground">
                            {corretorNames[simulacao.user_id] || '—'}
                          </span>
                        </TableCell>
                      )}
                      {veEquipe && (
                        <TableCell>
                          <span className="text-sm text-muted-foreground">
                            {corretorImob[simulacao.id] || '—'}
                          </span>
                        </TableCell>
                      )}
                      <TableCell>
                        {simulacao.empreendimento ? (
                          <span className="emp-pill">
                            <Building className="h-3 w-3" />
                            {simulacao.empreendimento}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-mono text-sm tabular-nums">{formatCurrencyValue(simulacao.valor_venda)}</span>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className="font-mono text-sm tabular-nums">{formatCurrencyValue(simulacao.pro_soluto_final)}</span>
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const s = simulacao.status || 'rascunho';
                          if (s === 'aprovada') return <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">Aprovada</Badge>;
                          if (s === 'cancelada') return <Badge className="bg-slate-100 text-slate-700 border-slate-300">Cancelada</Badge>;
                          if (s === 'aguardando_aprovacao') return <Badge className="bg-amber-100 text-amber-700 border-amber-200">Aguardando</Badge>;
                          if (s === 'rejeitada') return (
                            <div className="space-y-1">
                              <Badge className="bg-red-100 text-red-700 border-red-200">Rejeitada</Badge>
                              {simulacao.motivo_rejeicao && (
                                <p className="text-xs text-red-600 max-w-[200px] leading-tight">{simulacao.motivo_rejeicao}</p>
                              )}
                            </div>
                          );
                          return <Badge variant="outline" className="text-muted-foreground">Rascunho</Badge>;
                        })()}
                      </TableCell>
                      <TableCell>
                        <span className="text-sm text-muted-foreground">
                          {format(new Date(simulacao.created_at), "dd/MM/yyyy", { locale: ptBR })}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <SimulacaoAcoesDialog
                          cliente={simulacao.cliente_nome}
                          empreendimento={simulacao.empreendimento}
                          acoes={[
                            { label: 'Abrir simulação', icon: Eye, onClick: () => handleViewDetails(simulacao), disabled: !simulacao.dados_completos },
                            can('simulacoes.ver_historico') && { label: 'Histórico da simulação', icon: History, onClick: () => setHistoricoTarget(simulacao.id) },
                            (simulacao.status || 'rascunho') === 'rascunho' && { label: 'Enviar para aprovação', icon: Send, onClick: () => handleEnviarAprovacao(simulacao) },
                            podeAprovar && simulacao.status === 'aguardando_aprovacao' && { label: 'Aprovar simulação', icon: CheckCircle2, onClick: () => setApproveTarget(simulacao.id) },
                            podeAprovar && simulacao.status === 'aguardando_aprovacao' && { label: 'Rejeitar simulação', icon: XCircle, destructive: true, onClick: () => { setRejectTarget(simulacao.id); setMotivoRejeicao(''); } },
                            !!simulacao.dados_completos && { label: "Baixar prévia (marca d'água)", icon: FileDown, onClick: () => handleDownloadPdf(simulacao, true) },
                            simulacao.status !== 'cancelada' && ((simulacao.status || 'rascunho') === 'aprovada' || can('simulacoes.gerenciar_todas')) && simulacao.dados_completos && { label: 'Baixar PDF oficial', icon: FileDown, onClick: () => handleDownloadPdf(simulacao, false) },
                            podeCancelarSimulacao(can, simulacao.status) && { label: 'Cancelar simulação aprovada', icon: XCircle, destructive: true, onClick: () => setCancelarTarget(simulacao) },
                            { label: 'Duplicar simulação', icon: Copy, onClick: () => handleDuplicate(simulacao), disabled: !simulacao.dados_completos },
                            (simulacao.status || 'rascunho') === 'rascunho' && { label: 'Excluir simulação', icon: Trash2, destructive: true, onClick: () => setDeleteTarget(simulacao.id) },
                          ]}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {can('simulacoes.ver_historico') && (
        <HistoricoAprovacaoDialog simulacaoId={historicoTarget} onClose={() => setHistoricoTarget(null)} />
      )}

      <CancelarSimulacaoDialog
        simulacao={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelada={(id) => setSimulacoes((anteriores) => anteriores.map((s) => s.id === id ? { ...s, status: 'cancelada' } : s))}
      />

      {/* key: cada simulação abre a caixa do zero, sem o resultado da consulta anterior */}
      <DuplicarSimulacaoDialog
        key={duplicarTarget?.id ?? 'nenhuma'}
        simulacao={duplicarTarget}
        onClose={() => setDuplicarTarget(null)}
      />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir simulação?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. A simulação será removida permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget) {
                  handleDelete(deleteTarget);
                  setDeleteTarget(null);
                }
              }}
            >
              Sim, excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!approveTarget} onOpenChange={(open) => !open && setApproveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aprovar simulação?</AlertDialogTitle>
            <AlertDialogDescription>
              Ao aprovar, o PDF oficial (sem marca d'água e com selo de aprovação) fica liberado
              para o cliente. Confirme apenas se o fluxo de pagamento estiver correto.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => approveTarget && handleAprovar(approveTarget)}
            >
              Sim, aprovar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!rejectTarget} onOpenChange={(open) => { if (!open) { setRejectTarget(null); setMotivoRejeicao(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar simulação</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="motivo-registros">
              Motivo da rejeição <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="motivo-registros"
              placeholder="Descreva o que precisa ser ajustado para o corretor corrigir."
              maxLength={500}
              rows={4}
              value={motivoRejeicao}
              onChange={(e) => setMotivoRejeicao(e.target.value)}
            />
            <p className="text-xs text-muted-foreground text-right">{motivoRejeicao.length}/500</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRejectTarget(null); setMotivoRejeicao(''); }}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={rejectLoading} onClick={handleRejeitar}>
              {rejectLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar rejeição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MeusRegistros;
