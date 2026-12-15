import { SimulacaoAcoesDialog } from '@/components/simulacoes/SimulacaoAcoesDialog';
import { CancelarSimulacaoDialog, type AlvoCancelamento } from '@/components/simulacoes/CancelarSimulacaoDialog';
import { podeCancelarSimulacao } from '@/lib/cancelarSimulacao';
import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Search, Filter, FileDown, BarChart3, TrendingUp, Users, Building, CheckCircle2, XCircle, Send, History } from 'lucide-react';
import { HistoricoAprovacaoDialog } from '@/components/simulacoes/HistoricoAprovacaoDialog';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { calculateTotalFamilyIncome } from '@/lib/calculations';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { patchAprovar, patchRejeitar, patchEnviarParaAprovacao } from '@/lib/simulacaoStatus';
import { FiltrosRegistrosCampos } from '@/components/simulacoes/FiltrosRegistrosCampos';
import { FILTROS_VAZIOS, contarFiltrosAtivos, filtrarRegistros, type FiltrosRegistros } from '@/lib/filtrosRegistros';

interface SimulacaoRow {
  id: string;
  created_at: string;
  user_id: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  dados_completos: any;
  status: string;
  motivo_rejeicao: string | null;
  aprovado_por: string | null;
  aprovado_em: string | null;
  corretor_nome?: string;
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  rascunho:             { label: 'Rascunho',   className: 'bg-muted text-muted-foreground' },
  aguardando_aprovacao: { label: 'Aguardando', className: 'bg-amber-100 text-amber-800 border-amber-200' },
  aprovada:             { label: 'Aprovada',   className: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  rejeitada:            { label: 'Rejeitada',  className: 'bg-rose-100 text-rose-800 border-rose-200' },
  cancelada:            { label: 'Cancelada',  className: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export default function AdminSimulacoes() {
  const { toast } = useToast();
  const { user, can, podeAprovar } = useAuth();
  // Ver a aba não é o mesmo que decidir: um perfil só de consulta enxerga tudo
  // aqui, mas não altera. O banco aplica a mesma regra em simulacoes_update.
  const podeDecidir = can('simulacoes.gerenciar_todas') || podeAprovar;
  const [simulacoes, setSimulacoes] = useState<SimulacaoRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filtros, setFiltros] = useState<FiltrosRegistros>(FILTROS_VAZIOS);
  const atualizarFiltros = (parcial: Partial<FiltrosRegistros>) => setFiltros((anterior) => ({ ...anterior, ...parcial }));
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [historicoTarget, setHistoricoTarget] = useState<string | null>(null);
  const [approveTarget, setApproveTarget] = useState<string | null>(null);
  const [cancelarTarget, setCancelarTarget] = useState<AlvoCancelamento | null>(null);
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const patchStatus = (id: string, patch: Partial<SimulacaoRow>) =>
    setSimulacoes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  async function handleEnviarAprovacao(id: string) {
    try {
      const patch = patchEnviarParaAprovacao();
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', id);
      if (error) throw error;
      patchStatus(id, patch);
      toast({ title: 'Enviada para aprovação' });
    } catch {
      toast({ title: 'Erro', description: 'Não foi possível enviar para aprovação.', variant: 'destructive', duration: 5000 });
    }
  }

  async function handleAprovar(id: string) {
    if (!user) {
      toast({ title: 'Sessão expirada', description: 'Entre novamente para aprovar.', variant: 'destructive', duration: 5000 });
      return;
    }
    setActionLoading(true);
    try {
      const patch = patchAprovar(user.id);
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', id);
      if (error) throw error;
      patchStatus(id, patch);
      toast({ title: 'Simulação aprovada', description: 'O PDF oficial já pode ser gerado.' });
    } catch {
      toast({ title: 'Erro ao aprovar', description: 'Não foi possível aprovar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setActionLoading(false);
      setApproveTarget(null);
    }
  }

  async function handleRejeitar() {
    if (!rejectTarget) return;
    if (!motivoRejeicao.trim()) {
      toast({ title: 'Motivo obrigatório', description: 'Informe o motivo da rejeição.', variant: 'destructive', duration: 5000 });
      return;
    }
    setActionLoading(true);
    try {
      const patch = patchRejeitar(motivoRejeicao.trim());
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', rejectTarget);
      if (error) throw error;
      patchStatus(rejectTarget, patch);
      toast({ title: 'Simulação rejeitada', description: 'O motivo foi registrado.' });
    } catch {
      toast({ title: 'Erro ao rejeitar', description: 'Não foi possível rejeitar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setActionLoading(false);
      setRejectTarget(null);
      setMotivoRejeicao('');
    }
  }

  useEffect(() => {
    fetchSimulacoes();
  }, []);

  async function fetchSimulacoes() {
    try {
      const { data: sims } = await supabase
        .from('simulacoes')
        .select('id, created_at, user_id, cliente_nome, empreendimento, valor_venda, pro_soluto_final, dados_completos, status, motivo_rejeicao, aprovado_por, aprovado_em')
        .order('created_at', { ascending: false });

      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, full_name');

      const profileMap = new Map(
        (profiles || []).map((p) => [p.user_id, p.full_name])
      );

      setSimulacoes(
        (sims || []).map((s) => ({
          ...s,
          corretor_nome: profileMap.get(s.user_id) || 'Desconhecido',
        }))
      );
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error fetching simulacoes:', error);
    } finally {
      setIsLoading(false);
    }
  }

  // Mesmos dados que Meus Registros usa nos filtros: nome do corretor por usuário e
  // imobiliária (campo intermediary da própria simulação) por simulação.
  const contextoFiltros = useMemo(() => {
    const nomeCorretor: Record<string, string> = {};
    const imobiliariaPorSimulacao: Record<string, string> = {};
    for (const s of simulacoes) {
      nomeCorretor[s.user_id] = s.corretor_nome || '—';
      const imobiliaria = s.dados_completos?.intermediary?.imobiliaria_name;
      if (imobiliaria) imobiliariaPorSimulacao[s.id] = imobiliaria;
    }
    return { nomeCorretor, imobiliariaPorSimulacao };
  }, [simulacoes]);

  const filtered = useMemo(
    () => filtrarRegistros(simulacoes, filtros, contextoFiltros),
    [simulacoes, filtros, contextoFiltros],
  );
  const filtrosAtivos = contarFiltrosAtivos(filtros);

  const opcoesCorretor = useMemo(
    () => Object.entries(contextoFiltros.nomeCorretor)
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [contextoFiltros],
  );
  const opcoesImobiliaria = useMemo(
    () => [...new Set(Object.values(contextoFiltros.imobiliariaPorSimulacao))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [contextoFiltros],
  );
  const opcoesEmpreendimento = useMemo(
    () => [...new Set(simulacoes.map((s) => s.empreendimento).filter(Boolean))] as string[],
    [simulacoes],
  );

  const totalValor = simulacoes.reduce((s, sim) => s + (sim.valor_venda || 0), 0);
  const corretoresUnicos = new Set(simulacoes.map((s) => s.user_id)).size;
  const empreendimentosUnicos = opcoesEmpreendimento.length;

  const formatCurrency = (value: number | null) => {
    if (!value) return '—';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const handleDownloadPdf = async (s: SimulacaoRow) => {
    if (!s.dados_completos) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    setDownloadingId(s.id);
    try {
      const d = s.dados_completos;
      const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
      await generatePaymentFlowPdf({
        clients:              d.clients || [],
        property:             d.property || {},
        intermediary:         d.intermediary || {},
        summary:              d.summary || {},
        flow:                 d.flow || [],
        simulationDate:       d.simulation_params?.simulation_start_date || '',
        amortizationSystem:   d.approval_letter?.amortization_system,
        constructionMonths:   d.simulation_params?.construction_months || 24,
        monthlyIncomeCeiling: d.monthlyIncomeCeiling || 0,
        commitmentPercentage: d.commitmentPercentage || 30,
        totalFamilyIncome:    d.totalFamilyIncome || d.totalIncome || calculateTotalFamilyIncome(d.clients || []),
        hasResidualBalance:   d.hasResidualBalance || false,
        residualBalance:      d.residualBalance || 0,
        hasGuarantor:         d.simulation_params?.has_guarantor || false,
        guarantorName:        d.simulation_params?.guarantor_name || '',
        guarantorEmail:       d.simulation_params?.guarantor_email || '',
        modalidade:           d.simulation_params?.modalidade || '',
        tipoVenda:            d.simulation_params?.tipo_venda ?? 'normal',
        pendencias:           d.simulation_params?.pendencias_venda,
        simulationId:         s.id,
      }, s.status === 'cancelada' || (s.status !== 'aprovada' && !can('simulacoes.gerenciar_todas')));
    } catch {
      toast({ title: 'Erro ao gerar PDF', variant: 'destructive' });
    } finally {
      setDownloadingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total de simulações', value: simulacoes.length, icon: <BarChart3 className="h-4 w-4" />, color: 'text-primary bg-primary/10' },
          { label: 'Valor total simulado', value: formatCurrency(totalValor), icon: <TrendingUp className="h-4 w-4" />, color: 'text-emerald-600 bg-emerald-100' },
          { label: 'Corretores ativos', value: corretoresUnicos, icon: <Users className="h-4 w-4" />, color: 'text-blue-600 bg-blue-100' },
          { label: 'Empreendimentos', value: empreendimentosUnicos, icon: <Building className="h-4 w-4" />, color: 'text-amber-600 bg-amber-100' },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`flex h-9 w-9 items-center justify-center rounded-lg flex-shrink-0 ${s.color}`}>
                {s.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground truncate">{s.label}</p>
                <p className="text-lg font-bold leading-tight truncate">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filtros */}
      <Card className="overflow-hidden">
        <div className="flex flex-col sm:flex-row gap-2.5 p-4 border-b">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por cliente, CPF, unidade ou corretor..."
              value={filtros.busca}
              onChange={(e) => atualizarFiltros({ busca: e.target.value })}
              className="pl-9"
            />
          </div>
          <Select value={filtros.empreendimento} onValueChange={(v) => atualizarFiltros({ empreendimento: v })}>
            <SelectTrigger className="w-full sm:w-[220px]">
              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue placeholder="Empreendimento" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os empreendimentos</SelectItem>
              {opcoesEmpreendimento.map((emp) => (
                <SelectItem key={emp} value={emp}>{emp}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <FiltrosRegistrosCampos
          filtros={filtros}
          onChange={atualizarFiltros}
          onLimpar={() => setFiltros(FILTROS_VAZIOS)}
          filtrosAtivos={filtrosAtivos}
          veEquipe
          corretores={opcoesCorretor}
          imobiliarias={opcoesImobiliaria}
        />
      </Card>

      {/* Contagem */}
      <p className="text-sm text-muted-foreground">
        {filtered.length === simulacoes.length
          ? `${simulacoes.length} simulação(ões)`
          : `${filtered.length} de ${simulacoes.length} simulação(ões)`}
      </p>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="font-semibold">Corretor</TableHead>
                <TableHead className="font-semibold">Cliente</TableHead>
                <TableHead className="font-semibold">Empreendimento</TableHead>
                <TableHead className="text-right font-semibold">Valor de Venda</TableHead>
                <TableHead className="text-right font-semibold">Pró-Soluto</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Data</TableHead>
                <TableHead className="text-right font-semibold">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    <BarChart3 className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    Nenhuma simulação encontrada
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s) => (
                  <TableRow key={s.id} className="hover:bg-muted/30">
                    <TableCell className="font-medium">{s.corretor_nome}</TableCell>
                    <TableCell>{s.cliente_nome}</TableCell>
                    <TableCell>
                      {s.empreendimento
                        ? <Badge variant="secondary" className="text-xs font-normal">{s.empreendimento}</Badge>
                        : <span className="text-muted-foreground text-sm">—</span>}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatCurrency(s.valor_venda)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatCurrency(s.pro_soluto_final)}
                    </TableCell>
                    <TableCell>
                      {(() => {
                        const st = s.status || 'rascunho';
                        const meta = STATUS_META[st] ?? STATUS_META.rascunho;
                        return (
                          <div className="flex flex-col gap-0.5">
                            <Badge variant="outline" className={`text-xs font-medium w-fit ${meta.className}`}>
                              {meta.label}
                            </Badge>
                            {st === 'rejeitada' && s.motivo_rejeicao && (
                              <span className="text-[11px] text-rose-700 max-w-[180px] truncate" title={s.motivo_rejeicao}>
                                {s.motivo_rejeicao}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {format(new Date(s.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                    </TableCell>
                    <TableCell>
                      <SimulacaoAcoesDialog
                        cliente={s.cliente_nome}
                        empreendimento={s.empreendimento}
                        acoes={[
                          podeDecidir && (s.status || 'rascunho') === 'rascunho' && { label: 'Enviar para aprovação', icon: Send, onClick: () => handleEnviarAprovacao(s.id) },
                          podeDecidir && s.status === 'aguardando_aprovacao' && { label: 'Aprovar simulação', icon: CheckCircle2, onClick: () => setApproveTarget(s.id) },
                          podeDecidir && s.status === 'aguardando_aprovacao' && { label: 'Rejeitar simulação', icon: XCircle, destructive: true, onClick: () => { setRejectTarget(s.id); setMotivoRejeicao(''); } },
                          can('simulacoes.ver_historico') && { label: 'Histórico da simulação', icon: History, onClick: () => setHistoricoTarget(s.id) },
                          podeCancelarSimulacao(can, s.status) && { label: 'Cancelar simulação aprovada', icon: XCircle, destructive: true, onClick: () => setCancelarTarget(s) },
                          { label: downloadingId === s.id ? 'Gerando PDF...' : 'Baixar PDF', icon: FileDown, disabled: !s.dados_completos || downloadingId === s.id, onClick: () => handleDownloadPdf(s) },
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <CancelarSimulacaoDialog simulacao={cancelarTarget} onClose={() => setCancelarTarget(null)} onCancelada={(id) => patchStatus(id, { status: 'cancelada' })} />

      {can('simulacoes.ver_historico') && (
        <HistoricoAprovacaoDialog simulacaoId={historicoTarget} onClose={() => setHistoricoTarget(null)} />
      )}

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
            <Label htmlFor="motivo-admin">
              Motivo da rejeição <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="motivo-admin"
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
            <Button variant="destructive" disabled={actionLoading} onClick={handleRejeitar}>
              {actionLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar rejeição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
