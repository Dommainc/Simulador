import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Loader2, Eye, FileText, PlusCircle, Trash2, PenLine, Copy, FileDown, Search } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { generatePaymentFlowPdf } from '@/lib/pdfGenerator';

interface SimulacaoRecord {
  id: string;
  created_at: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  dados_completos: any;
}

const MeusRegistros = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [simulacoes, setSimulacoes] = useState<SimulacaoRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterEmp, setFilterEmp] = useState('');

  const fetchSimulacoes = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('simulacoes')
        .select('id, created_at, cliente_nome, empreendimento, valor_venda, pro_soluto_final, dados_completos')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSimulacoes(data || []);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error fetching simulacoes:', error);
      toast({ title: 'Erro ao carregar', description: 'Não foi possível carregar suas simulações.', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    if (user) fetchSimulacoes();
  }, [user, fetchSimulacoes]);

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

  const handleViewDetails = (simulacao: SimulacaoRecord) => {
    if (!simulacao.dados_completos) {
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

  const handleDownloadPdf = (simulacao: SimulacaoRecord) => {
    const d = simulacao.dados_completos;
    if (!d) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    try {
      generatePaymentFlowPdf({
        clients: d.clients || [],
        property: d.property || {},
        intermediary: d.intermediary || {},
        summary: d.summary || {},
        flow: d.flow || [],
        simulationDate: d.simulation_params?.simulation_start_date || '',
        constructionMonths: d.simulation_params?.construction_months || 24,
        entryTermMonths: d.simulation_params?.entry_term_months || 60,
        monthlyIncomeCeiling: d.monthlyIncomeCeiling || 0,
        commitmentPercentage: d.commitmentPercentage || 30,
        totalFamilyIncome: d.totalFamilyIncome || 0,
        hasResidualBalance: d.hasResidualBalance || false,
        residualBalance: d.residualBalance || 0,
        hasGuarantor: d.simulation_params?.has_guarantor || false,
        guarantorName: d.simulation_params?.guarantor_name || '',
        guarantorEmail: d.simulation_params?.guarantor_email || '',
        modalidade: d.simulation_params?.modalidade || '',
        simulationId: simulacao.id,
      });
    } catch {
      toast({ title: 'Erro ao gerar PDF', description: 'Não foi possível gerar o PDF desta simulação.', variant: 'destructive' });
    }
  };

  const handleDuplicate = async (simulacao: SimulacaoRecord) => {
    try {
      const { error } = await supabase.from('simulacoes').insert({
        user_id: user?.id,
        cliente_nome: simulacao.cliente_nome + ' (cópia)',
        empreendimento: simulacao.empreendimento,
        valor_venda: simulacao.valor_venda,
        pro_soluto_final: simulacao.pro_soluto_final,
        dados_completos: simulacao.dados_completos,
      });
      if (error) throw error;
      toast({ title: 'Simulação duplicada', description: 'A cópia foi salva em Meus Registros.' });
      await fetchSimulacoes();
    } catch {
      toast({ title: 'Erro ao duplicar', description: 'Não foi possível duplicar a simulação.', variant: 'destructive' });
    }
  };

  const formatCurrencyValue = (value: number | null) => {
    if (!value) return '-';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const filtered = simulacoes.filter(s => {
    const matchSearch = !search ||
      s.cliente_nome.toLowerCase().includes(search.toLowerCase()) ||
      (s.empreendimento || '').toLowerCase().includes(search.toLowerCase());
    const matchEmp = !filterEmp || filterEmp === 'all' || s.empreendimento === filterEmp;
    return matchSearch && matchEmp;
  });

  const empreendimentosUnicos = [...new Set(simulacoes.map(s => s.empreendimento).filter(Boolean))] as string[];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Meus Registros</h1>
          <p className="text-muted-foreground">Gerencie suas simulações salvas</p>
        </div>
        <Button onClick={() => navigate('/dashboard/nova-simulacao')}>
          <PlusCircle className="mr-2 h-4 w-4" />
          Nova Simulação
        </Button>
      </div>

      {simulacoes.length === 0 ? (
        <Card className="text-center py-12">
          <CardContent className="space-y-4">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground" />
            <div>
              <h3 className="font-semibold text-lg">Nenhuma simulação encontrada</h3>
              <p className="text-muted-foreground">Você ainda não salvou nenhuma simulação. Comece agora!</p>
            </div>
            <Button onClick={() => navigate('/dashboard/nova-simulacao')}>
              <PlusCircle className="mr-2 h-4 w-4" />
              Criar Primeira Simulação
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Simulações</CardTitle>
            <CardDescription>{filtered.length} de {simulacoes.length} registro(s)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Search and Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por cliente ou empreendimento..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={filterEmp} onValueChange={setFilterEmp}>
                <SelectTrigger className="w-full sm:w-[220px]">
                  <SelectValue placeholder="Empreendimento" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {empreendimentosUnicos.map(emp => (
                    <SelectItem key={emp} value={emp}>{emp}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Empreendimento</TableHead>
                    <TableHead className="text-right">Valor de Venda</TableHead>
                    <TableHead className="text-right">Pró-Soluto</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((simulacao) => (
                    <TableRow key={simulacao.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <span>{simulacao.cliente_nome}</span>
                          {hasManualAdjustment(simulacao) && (
                            <Badge variant="secondary" className="gap-1">
                              <PenLine className="h-3 w-3" />
                              Ajuste Manual
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{simulacao.empreendimento || '-'}</TableCell>
                      <TableCell className="text-right font-mono">{formatCurrencyValue(simulacao.valor_venda)}</TableCell>
                      <TableCell className="text-right font-mono">{formatCurrencyValue(simulacao.pro_soluto_final)}</TableCell>
                      <TableCell>
                        {format(new Date(simulacao.created_at), "dd/MM/yyyy", { locale: ptBR })}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => handleViewDetails(simulacao)} title="Visualizar">
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDownloadPdf(simulacao)} title="Baixar PDF">
                            <FileDown className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDuplicate(simulacao)} title="Duplicar simulação">
                            <Copy className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(simulacao.id)}
                            className="text-destructive hover:text-destructive"
                            title="Excluir"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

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
    </div>
  );
};

export default MeusRegistros;
