import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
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
import { Input } from '@/components/ui/input';
import { Loader2, ClipboardCheck, Eye, CheckCircle2, XCircle, Search } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { patchAprovar, patchRejeitar } from '@/lib/simulacaoStatus';

interface SimulacaoPendente {
  id: string;
  created_at: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  dados_completos: any;
  user_id: string;
}

const formatCurrency = (v: number | null) =>
  v == null
    ? '—'
    : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const Aprovacoes = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [simulacoes, setSimulacoes] = useState<SimulacaoPendente[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Quem enviou cada simulação para aprovação (id da simulação → nome).
  const [remetentes, setRemetentes] = useState<Record<string, string>>({});

  // Approve dialog
  const [approveTarget, setApproveTarget] = useState<string | null>(null);

  // Reject dialog
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState('');
  const [rejectLoading, setRejectLoading] = useState(false);

  // Filtros
  const [search, setSearch] = useState('');
  const [filterEmp, setFilterEmp] = useState('');

  // Quem enviou: o autor do evento "enviada" no histórico, quando a pessoa pode
  // lê-lo (inclui quem enviou por outra pessoa, pelo painel); senão, o dono da
  // simulação, que é quem envia pelo caminho normal — as enviadas antes do
  // histórico existir só têm essa informação. Falha aqui nunca derruba a lista.
  const carregarRemetentes = async (pendentes: SimulacaoPendente[]) => {
    if (pendentes.length === 0) return;
    try {
      const ids = pendentes.map((s) => s.id);
      const donos = [...new Set(pendentes.map((s) => s.user_id).filter(Boolean))];
      const [{ data: eventos }, { data: perfis }] = await Promise.all([
        supabase
          .from('simulacao_historico')
          .select('simulacao_id, usuario_nome, criado_em')
          .eq('evento', 'enviada')
          .in('simulacao_id', ids)
          .order('criado_em', { ascending: false }),
        supabase.from('profiles').select('user_id, full_name').in('user_id', donos),
      ]);

      const nomeDoDono = new Map((perfis ?? []).map((p) => [p.user_id, p.full_name]));
      const doHistorico = new Map<string, string>();
      for (const e of eventos ?? []) {
        if (e.usuario_nome && !doHistorico.has(e.simulacao_id)) doHistorico.set(e.simulacao_id, e.usuario_nome);
      }

      const mapa: Record<string, string> = {};
      for (const s of pendentes) {
        const nome = doHistorico.get(s.id) ?? nomeDoDono.get(s.user_id);
        if (nome) mapa[s.id] = nome;
      }
      setRemetentes(mapa);
    } catch {
      // Sem nomes a coluna mostra "—"; a lista de aprovação segue funcionando.
    }
  };

  const fetchSimulacoes = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('simulacoes')
        .select('id, created_at, cliente_nome, empreendimento, valor_venda, dados_completos, user_id')
        .eq('status', 'aguardando_aprovacao')
        .order('created_at', { ascending: false });

      if (error) throw error;
      const pendentes = (data as SimulacaoPendente[]) || [];
      setSimulacoes(pendentes);
      carregarRemetentes(pendentes);
    } catch {
      toast({ title: 'Erro ao carregar', description: 'Não foi possível carregar as simulações pendentes.', variant: 'destructive', duration: 5000 });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchSimulacoes();
  }, [fetchSimulacoes]);

  const handleRevisar = async (sim: SimulacaoPendente) => {
    if (!sim.dados_completos) {
      toast({ title: 'Sem dados', description: 'Esta simulação não possui dados para gerar prévia.', variant: 'destructive', duration: 5000 });
      return;
    }
    // jsPDF só é buscado quando o aprovador de fato pede a prévia.
    const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
    await generatePaymentFlowPdf(sim.dados_completos, true);
  };

  const handleAprovar = async (id: string) => {
    if (!user) {
      toast({ title: 'Sessão expirada', description: 'Entre novamente para aprovar.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      const { error } = await supabase
        .from('simulacoes')
        .update(patchAprovar(user.id))
        .eq('id', id);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== id));
      toast({ title: 'Simulação aprovada', description: 'A simulação foi aprovada com sucesso.' });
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
      const { error } = await supabase
        .from('simulacoes')
        .update(patchRejeitar(motivoRejeicao.trim()))
        .eq('id', rejectTarget);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== rejectTarget));
      toast({ title: 'Simulação rejeitada', description: 'A simulação foi rejeitada.' });
    } catch {
      toast({ title: 'Erro ao rejeitar', description: 'Não foi possível rejeitar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setRejectLoading(false);
      setRejectTarget(null);
      setMotivoRejeicao('');
    }
  };

  const simulacoesFiltradas = simulacoes.filter((s) => {
    const q = search.toLowerCase();
    const matchSearch = !q || s.cliente_nome?.toLowerCase().includes(q);
    const matchEmp = !filterEmp || (s.empreendimento ?? '').toLowerCase().includes(filterEmp.toLowerCase());
    return matchSearch && matchEmp;
  });

  // Lista única de empreendimentos para o select
  const empreendimentos = Array.from(new Set(simulacoes.map((s) => s.empreendimento).filter(Boolean))) as string[];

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
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          Aprovações
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Simulações aguardando sua aprovação
        </p>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por cliente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={filterEmp}
          onChange={(e) => setFilterEmp(e.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring min-w-[180px]"
        >
          <option value="">Todos os empreendimentos</option>
          {empreendimentos.map((emp) => (
            <option key={emp} value={emp}>{emp}</option>
          ))}
        </select>
        {(search || filterEmp) && (
          <button
            onClick={() => { setSearch(''); setFilterEmp(''); }}
            className="text-sm text-muted-foreground hover:text-foreground underline"
          >
            Limpar filtros
          </button>
        )}
        <span className="text-sm text-muted-foreground ml-auto">
          {simulacoesFiltradas.length} de {simulacoes.length} simulação(ões)
        </span>
      </div>

      {simulacoesFiltradas.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 py-20 px-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 mb-5">
            <ClipboardCheck className="h-7 w-7 text-primary" />
          </div>
          <h3 className="font-semibold text-lg text-foreground">
            {search || filterEmp ? 'Nenhuma simulação encontrada' : 'Nenhuma simulação pendente'}
          </h3>
          <p className="text-muted-foreground text-sm mt-2">
            {search || filterEmp ? 'Tente ajustar os filtros.' : 'Não há simulações aguardando aprovação no momento.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Cliente</TableHead>
                <TableHead>Empreendimento</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Enviado por</TableHead>
                <TableHead>Enviado em</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {simulacoesFiltradas.map((sim) => (
                <TableRow key={sim.id}>
                  <TableCell className="font-medium">{sim.cliente_nome}</TableCell>
                  <TableCell>{sim.empreendimento || '—'}</TableCell>
                  <TableCell className="text-right">{formatCurrency(sim.valor_venda)}</TableCell>
                  <TableCell>{remetentes[sim.id] || '—'}</TableCell>
                  <TableCell>
                    {format(new Date(sim.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRevisar(sim)}
                        title="Baixar prévia com marca d'água"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" />
                        Revisar
                      </Button>
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => setApproveTarget(sim.id)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                        Aprovar
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => { setRejectTarget(sim.id); setMotivoRejeicao(''); }}
                      >
                        <XCircle className="h-3.5 w-3.5 mr-1" />
                        Rejeitar
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Approve Confirmation Dialog */}
      <AlertDialog open={!!approveTarget} onOpenChange={(o) => !o && setApproveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar aprovação</AlertDialogTitle>
            <AlertDialogDescription>
              Ao aprovar, o corretor poderá baixar a versão oficial desta simulação. Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 hover:bg-emerald-700"
              onClick={() => approveTarget && handleAprovar(approveTarget)}
            >
              Aprovar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reject Dialog */}
      <Dialog open={!!rejectTarget} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar simulação</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="motivo">Motivo da rejeição <span className="text-destructive">*</span></Label>
            <Textarea
              id="motivo"
              placeholder="Descreva o motivo da rejeição..."
              maxLength={500}
              value={motivoRejeicao}
              onChange={(e) => setMotivoRejeicao(e.target.value)}
              rows={4}
            />
            <p className="text-xs text-muted-foreground text-right">{motivoRejeicao.length}/500</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancelar</Button>
            <Button
              variant="destructive"
              disabled={!motivoRejeicao.trim() || rejectLoading}
              onClick={handleRejeitar}
            >
              {rejectLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Rejeitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Aprovacoes;
