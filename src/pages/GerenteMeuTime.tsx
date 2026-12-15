import { useState, useEffect, useCallback } from 'react';
import { CabecalhoPagina } from '@/components/layout/shell/CabecalhoPagina';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Users, BarChart3, TrendingUp, Eye, FileDown } from 'lucide-react';
import { calculateTotalFamilyIncome } from '@/lib/calculations';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface CorretorStats {
  user_id: string;
  full_name: string;
  email: string;
  simulacoes_count: number;
  valor_total: number;
  ultima_simulacao: string | null;
}

interface SimulacaoRow {
  id: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  created_at: string;
  status: string;
  dados_completos: any;
}

export default function GerenteMeuTime() {
  const { user, can } = useAuth();
  const { toast } = useToast();

  const [teamName, setTeamName] = useState('');
  const [corretores, setCorretores] = useState<CorretorStats[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busca, setBusca] = useState('');

  // Modal simulações
  const [modalCorretor, setModalCorretor] = useState<CorretorStats | null>(null);
  const [simulacoes, setSimulacoes] = useState<SimulacaoRow[]>([]);
  const [isLoadingSims, setIsLoadingSims] = useState(false);

  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);

  const fetchTeam = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      // O time vem do CVCRM (fonte da verdade), não das tabelas locais teams/team_members
      const { data: meuPerfil } = await supabase
        .from('profiles')
        .select('cvcrm_idtime, cvcrm_time_nome')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!meuPerfil?.cvcrm_idtime) {
        // Gerente ainda sem time atribuído no painel de Usuários
        setTeamName('Meu Time');
        setCorretores([]);
        setIsLoading(false);
        return;
      }

      setTeamName(meuPerfil.cvcrm_time_nome || 'Meu Time');

      // Corretores do mesmo time, exceto o próprio gerente
      const { data: membersData } = await supabase
        .from('profiles')
        .select('user_id')
        .eq('cvcrm_idtime', meuPerfil.cvcrm_idtime)
        .neq('user_id', user.id);

      if (!membersData || membersData.length === 0) {
        setCorretores([]);
        setIsLoading(false);
        return;
      }

      const corretorIds = membersData.map(m => m.user_id);

      // Buscar perfis
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('user_id, full_name, email')
        .in('user_id', corretorIds);

      // Buscar simulações dos corretores
      const { data: simsData } = await supabase
        .from('simulacoes')
        .select('user_id, valor_venda, created_at')
        .in('user_id', corretorIds);

      const stats: CorretorStats[] = corretorIds.map(uid => {
        const profile = (profilesData || []).find(p => p.user_id === uid);
        const userSims = (simsData || []).filter(s => s.user_id === uid);
        const sorted = [...userSims].sort((a, b) => b.created_at.localeCompare(a.created_at));
        return {
          user_id: uid,
          full_name: profile?.full_name || 'Usuário',
          email: profile?.email || '',
          simulacoes_count: userSims.length,
          valor_total: userSims.reduce((s, sim) => s + (sim.valor_venda || 0), 0),
          ultima_simulacao: sorted[0]?.created_at || null,
        };
      });

      setCorretores(stats.sort((a, b) => b.simulacoes_count - a.simulacoes_count));
    } catch {
      toast({ title: 'Erro ao carregar dados do time', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [user, toast]);

  useEffect(() => { fetchTeam(); }, [fetchTeam]);

  const openModalCorretor = async (corretor: CorretorStats) => {
    setModalCorretor(corretor);
    setIsLoadingSims(true);
    try {
      const { data } = await supabase
        .from('simulacoes')
        .select('id, cliente_nome, empreendimento, valor_venda, pro_soluto_final, created_at, status, dados_completos')
        .eq('user_id', corretor.user_id)
        .order('created_at', { ascending: false });
      setSimulacoes(data || []);
    } catch {
      toast({ title: 'Erro ao carregar simulações', variant: 'destructive' });
    } finally {
      setIsLoadingSims(false);
    }
  };

  const handleDownloadPdf = async (s: SimulacaoRow) => {
    const d = s.dados_completos;
    if (!d) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    try {
      const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
      await generatePaymentFlowPdf({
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
        tipoVenda: d.simulation_params?.tipo_venda ?? 'normal',
        pendencias: d.simulation_params?.pendencias_venda,
        simulationId: s.id,
      }, s.status === 'cancelada' || (s.status !== 'aprovada' && !can('simulacoes.gerenciar_todas')));
    } catch {
      toast({ title: 'Erro ao gerar PDF', variant: 'destructive' });
    }
  };

  const totalSims = corretores.reduce((s, c) => s + c.simulacoes_count, 0);
  const totalVendas = corretores.reduce((s, c) => s + c.valor_total, 0);
  const media = corretores.length > 0 ? totalSims / corretores.length : 0;

  const filtrados = corretores.filter(c =>
    c.full_name.toLowerCase().includes(busca.toLowerCase())
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (corretores.length === 0 && !isLoading) {
    return (
      <div className="space-y-4 animate-fade-in">
        <CabecalhoPagina sobretitulo="Equipe" titulo="Meu time" />
        <Card>
          <CardContent className="p-8 text-center">
            <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-lg font-medium">Nenhum corretor vinculado ao seu time ainda.</p>
            <p className="text-sm text-muted-foreground mt-1">Solicite ao administrador que adicione corretores ao seu time.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6 animate-fade-in">
        <CabecalhoPagina
          sobretitulo={teamName ? `Equipe · ${teamName}` : 'Equipe'}
          titulo="Meu time"
          descricao="Acompanhe a performance dos seus corretores."
        />

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Corretores', value: String(corretores.length), icon: <Users className="h-5 w-5 text-primary" /> },
            { label: 'Simulações', value: String(totalSims), icon: <BarChart3 className="h-5 w-5 text-blue-500" /> },
            { label: 'Valor Total', value: fmt(totalVendas), icon: <TrendingUp className="h-5 w-5 text-green-500" /> },
            { label: 'Média/Corretor', value: media.toFixed(1), icon: <BarChart3 className="h-5 w-5 text-amber-500" /> },
          ].map(s => (
            <Card key={s.label}>
              <CardContent className="flex items-center gap-3 p-4">
                <div className="rounded-lg bg-muted p-2">{s.icon}</div>
                <div>
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className="text-xl font-bold">{s.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Tabela de corretores */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Corretores</CardTitle>
                <Input
                  placeholder="Buscar..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-36 h-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {filtrados.map((c, i) => {
                  const pct = totalSims > 0 ? Math.round((c.simulacoes_count / totalSims) * 100) : 0;
                  return (
                    <div
                      key={c.user_id}
                      className="p-3 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
                      onClick={() => openModalCorretor(c)}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-sm text-muted-foreground w-5">{i + 1}</span>
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                          {c.full_name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{c.full_name}</p>
                          <p className="text-xs text-muted-foreground truncate">{c.email}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold">{c.simulacoes_count} sim.</p>
                          <p className="text-xs text-muted-foreground">{fmt(c.valor_total)}</p>
                        </div>
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div className="flex items-center gap-2 mt-2 ml-8">
                        <div className="flex-1 h-1.5 rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-xs text-muted-foreground">{pct}%</span>
                        {c.ultima_simulacao && (
                          <span className="text-xs text-muted-foreground ml-2">
                            última: {format(new Date(c.ultima_simulacao), 'dd/MM/yy', { locale: ptBR })}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground text-center mt-4">
                Clique em um corretor para ver suas simulações
              </p>
            </CardContent>
          </Card>

          {/* Ranking */}
          <Card>
            <CardHeader>
              <CardTitle>🏆 Ranking do Time</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {corretores.map((c, i) => {
                  const medals = ['🥇', '🥈', '🥉'];
                  return (
                    <div key={c.user_id} className="flex items-center gap-3">
                      <span className="text-lg w-8 text-center">
                        {medals[i] ?? `${i + 1}º`}
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                        {c.full_name.split(' ')[0][0]}{c.full_name.split(' ')[1]?.[0] || ''}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{c.full_name.split(' ')[0]}</p>
                        <p className="text-xs text-muted-foreground">{c.simulacoes_count} sim.</p>
                      </div>
                      <p className="text-sm font-bold">{fmt(c.valor_total)}</p>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal simulações do corretor */}
      <Dialog open={!!modalCorretor} onOpenChange={(open) => !open && setModalCorretor(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {modalCorretor?.full_name} — {modalCorretor?.simulacoes_count} simulações
            </DialogTitle>
          </DialogHeader>
          <div className="mt-2">
            {isLoadingSims ? (
              <div className="flex justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : simulacoes.length === 0 ? (
              <p className="text-muted-foreground text-center py-4">Nenhuma simulação encontrada.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Cliente</TableHead>
                      <TableHead>Empreendimento</TableHead>
                      <TableHead>Valor Venda</TableHead>
                      <TableHead>Pró-Soluto</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead className="text-right">PDF</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {simulacoes.map(s => (
                      <TableRow key={s.id}>
                        <TableCell>{s.cliente_nome}</TableCell>
                        <TableCell>{s.empreendimento || '-'}</TableCell>
                        <TableCell>
                          {s.valor_venda ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(s.valor_venda) : '-'}
                        </TableCell>
                        <TableCell>
                          {s.pro_soluto_final ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(s.pro_soluto_final) : '-'}
                        </TableCell>
                        <TableCell>
                          {format(new Date(s.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            disabled={!s.dados_completos}
                            onClick={() => handleDownloadPdf(s)}
                            title="Baixar PDF"
                          >
                            <FileDown className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
