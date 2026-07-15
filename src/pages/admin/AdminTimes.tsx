import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Loader2, Plus, ChevronDown, ChevronUp, Pencil, Trash2, Users, BarChart3, TrendingUp, X } from 'lucide-react';

interface ProfileUser {
  user_id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'gerente' | 'corretor';
}

interface TeamMember {
  id: string;
  user_id: string;
  role: 'gerente' | 'corretor';
  profile: ProfileUser;
  simulacoes_count?: number;
  valor_total?: number;
  ultima_simulacao?: string;
}

interface Team {
  id: string;
  nome: string;
  created_at: string;
  members: TeamMember[];
}

export default function AdminTimes() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [teams, setTeams] = useState<Team[]>([]);
  const [allUsers, setAllUsers] = useState<ProfileUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  // Modal criar/editar
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [nomeTime, setNomeTime] = useState('');
  const [gerenteSelecionado, setGerenteSelecionado] = useState('');
  const [corretoresSelecionados, setCorretoresSelecionados] = useState<string[]>([]);
  const [buscaMembro, setBuscaMembro] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Modal delete
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Buscar todos os usuários com roles
      const { data: rolesData } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .in('role', ['gerente', 'corretor']);

      const { data: profilesData } = await supabase
        .from('profiles')
        .select('user_id, full_name, email');

      const users: ProfileUser[] = (rolesData || []).map(r => {
        const p = (profilesData || []).find(pr => pr.user_id === r.user_id);
        return {
          user_id: r.user_id,
          full_name: p?.full_name || 'Sem nome',
          email: p?.email || '',
          role: r.role as 'gerente' | 'corretor',
        };
      });
      setAllUsers(users);

      // Buscar times e membros
      const { data: teamsData } = await supabase
        .from('teams')
        .select('id, nome, created_at')
        .order('created_at', { ascending: false });

      const { data: membersData } = await supabase
        .from('team_members')
        .select('id, team_id, user_id, role');

      // Buscar stats de simulacoes por user
      const { data: simsData } = await supabase
        .from('simulacoes')
        .select('user_id, valor_venda, created_at');

      const teamsBuilt: Team[] = (teamsData || []).map(t => {
        const teamMemberRows = (membersData || []).filter(m => m.team_id === t.id);
        const members: TeamMember[] = teamMemberRows.map(m => {
          const profile = users.find(u => u.user_id === m.user_id) || {
            user_id: m.user_id, full_name: 'Usuário', email: '', role: m.role as 'gerente' | 'corretor',
          };
          const userSims = (simsData || []).filter(s => s.user_id === m.user_id);
          const sorted = [...userSims].sort((a, b) => b.created_at.localeCompare(a.created_at));
          return {
            id: m.id,
            user_id: m.user_id,
            role: m.role as 'gerente' | 'corretor',
            profile,
            simulacoes_count: userSims.length,
            valor_total: userSims.reduce((s, sim) => s + (sim.valor_venda || 0), 0),
            ultima_simulacao: sorted[0]?.created_at
              ? new Date(sorted[0].created_at).toLocaleDateString('pt-BR')
              : '-',
          };
        });
        return { id: t.id, nome: t.nome, created_at: t.created_at, members };
      });

      setTeams(teamsBuilt);
    } catch {
      toast({ title: 'Erro ao carregar times', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openCreate = () => {
    setEditingTeam(null);
    setNomeTime('');
    setGerenteSelecionado('');
    setCorretoresSelecionados([]);
    setBuscaMembro('');
    setModalOpen(true);
  };

  const openEdit = (team: Team) => {
    setEditingTeam(team);
    setNomeTime(team.nome);
    const gerente = team.members.find(m => m.role === 'gerente');
    setGerenteSelecionado(gerente?.user_id || '');
    setCorretoresSelecionados(team.members.filter(m => m.role === 'corretor').map(m => m.user_id));
    setBuscaMembro('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!nomeTime.trim() || !gerenteSelecionado) return;
    setIsSaving(true);
    try {
      let teamId = editingTeam?.id;

      if (editingTeam) {
        await supabase.from('teams').update({ nome: nomeTime } as any).eq('id', editingTeam.id);
        await supabase.from('team_members').delete().eq('team_id', editingTeam.id);
      } else {
        const { data } = await supabase
          .from('teams')
          .insert({ nome: nomeTime, created_by: user?.id } as any)
          .select('id')
          .single();
        teamId = data?.id;
      }

      if (!teamId) throw new Error('ID do time não encontrado');

      const membersToInsert = [
        { team_id: teamId, user_id: gerenteSelecionado, role: 'gerente' },
        ...corretoresSelecionados.map(uid => ({ team_id: teamId!, user_id: uid, role: 'corretor' })),
      ];
      await supabase.from('team_members').insert(membersToInsert as any);

      toast({ title: editingTeam ? 'Time atualizado!' : 'Time criado com sucesso!' });
      setModalOpen(false);
      fetchData();
    } catch {
      toast({ title: 'Erro ao salvar time', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await supabase.from('teams').delete().eq('id', id);
      toast({ title: 'Time removido.' });
      fetchData();
    } catch {
      toast({ title: 'Erro ao remover time', variant: 'destructive' });
    }
  };

  const toggleCorretor = (uid: string) => {
    setCorretoresSelecionados(prev =>
      prev.includes(uid) ? prev.filter(x => x !== uid) : [...prev, uid]
    );
  };

  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);

  const totalCorretores = teams.reduce((s, t) => s + t.members.filter(m => m.role === 'corretor').length, 0);
  const totalSims = teams.reduce((s, t) => s + t.members.reduce((a, m) => a + (m.simulacoes_count || 0), 0), 0);

  const gerentesDisponiveis = allUsers.filter(u => u.role === 'gerente');
  const corretoresDisponiveis = allUsers
    .filter(u => u.role === 'corretor' && u.full_name.toLowerCase().includes(buscaMembro.toLowerCase()));

  const timesFiltrados = teams.filter(t =>
    t.nome.toLowerCase().includes(busca.toLowerCase()) ||
    t.members.find(m => m.role === 'gerente' && m.profile.full_name.toLowerCase().includes(busca.toLowerCase()))
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {[
          { label: 'Times ativos', value: teams.length, icon: <Users className="h-4 w-4" />, color: 'text-primary bg-primary/10' },
          { label: 'Corretores', value: totalCorretores, icon: <Users className="h-4 w-4" />, color: 'text-blue-600 bg-blue-100' },
          { label: 'Simulações totais', value: totalSims, icon: <BarChart3 className="h-4 w-4" />, color: 'text-emerald-600 bg-emerald-100' },
        ].map(s => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl flex-shrink-0 ${s.color}`}>{s.icon}</div>
              <div>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-2xl font-bold leading-tight">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <Input
          placeholder="Buscar time ou gerente..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="max-w-xs"
        />
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4 mr-2" />
          Novo Time
        </Button>
      </div>

      {/* Lista de times */}
      <div className="space-y-4">
        {timesFiltrados.length === 0 && (
          <Card>
            <CardContent className="p-8 text-center text-muted-foreground">
              Nenhum time encontrado. Clique em "Novo Time" para começar.
            </CardContent>
          </Card>
        )}
        {timesFiltrados.map(team => {
          const gerente = team.members.find(m => m.role === 'gerente');
          const corretores = team.members.filter(m => m.role === 'corretor');
          const totalVendas = corretores.reduce((s, c) => s + (c.valor_total || 0), 0);
          const totalSimsTime = corretores.reduce((s, c) => s + (c.simulacoes_count || 0), 0);
          const isOpen = expandedTeam === team.id;

          return (
            <Card key={team.id} className="overflow-hidden">
              {/* Linha principal */}
              <CardContent className="p-4 flex flex-col md:flex-row md:items-center gap-4">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0 text-primary font-bold text-sm">
                    {team.nome.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold text-base">{team.nome}</h3>
                      <Badge variant="secondary" className="text-xs">{corretores.length} corretor(es)</Badge>
                    </div>
                    {gerente && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Gerente: <span className="font-medium text-foreground">{gerente.profile.full_name}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-5 text-center">
                  <div>
                    <p className="text-lg font-bold text-primary">{totalSimsTime}</p>
                    <p className="text-xs text-muted-foreground">Simulações</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold">{fmt(totalVendas)}</p>
                    <p className="text-xs text-muted-foreground">Valor total</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => openEdit(team)}>
                    <Pencil className="h-3 w-3 mr-1" /> Editar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setExpandedTeam(isOpen ? null : team.id)}
                  >
                    {isOpen ? <ChevronUp className="h-3 w-3 mr-1" /> : <ChevronDown className="h-3 w-3 mr-1" />}
                    {isOpen ? 'Fechar' : 'Ver time'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    onClick={() => setDeleteTarget(team.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>

              {/* Expandido — corretores */}
              {isOpen && (
                <div className="border-t px-4 py-4 bg-muted/30">
                  <p className="text-sm font-medium mb-3">Corretores do time</p>
                  {corretores.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum corretor vinculado.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {corretores.map(c => (
                        <div key={c.id} className="flex items-center gap-3 rounded-lg border bg-background p-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-bold">
                            {c.profile.full_name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{c.profile.full_name}</p>
                            <p className="text-xs text-muted-foreground truncate">{c.profile.email}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold">{c.simulacoes_count}</p>
                            <p className="text-xs text-muted-foreground">simulações</p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold">{fmt(c.valor_total || 0)}</p>
                            <p className="text-xs text-muted-foreground">em vendas</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-muted-foreground">Última: {c.ultima_simulacao}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Modal criar/editar */}
      <Dialog open={modalOpen} onOpenChange={(open) => !isSaving && setModalOpen(open)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTeam ? 'Editar Time' : 'Novo Time'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label>Nome do Time *</Label>
              <Input
                value={nomeTime}
                onChange={(e) => setNomeTime(e.target.value)}
                placeholder="Ex: Time Alpha, Time SP Norte..."
              />
            </div>

            <div>
              <Label>Gerente Responsável *</Label>
              <Select value={gerenteSelecionado} onValueChange={setGerenteSelecionado}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o gerente" />
                </SelectTrigger>
                <SelectContent>
                  {gerentesDisponiveis.map(g => (
                    <SelectItem key={g.user_id} value={g.user_id}>{g.full_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <Label>Corretores do Time</Label>
                <Badge variant="outline">{corretoresSelecionados.length} selecionado(s)</Badge>
              </div>
              <Input
                placeholder="Buscar corretor..."
                value={buscaMembro}
                onChange={(e) => setBuscaMembro(e.target.value)}
              />
              <div className="max-h-48 overflow-y-auto mt-2 space-y-1 border rounded-md p-2">
                {corretoresDisponiveis.map(c => (
                  <label key={c.user_id} className="flex items-center gap-3 p-2 rounded hover:bg-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={corretoresSelecionados.includes(c.user_id)}
                      onChange={() => toggleCorretor(c.user_id)}
                      className="accent-primary"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{c.full_name}</p>
                      <p className="text-xs text-muted-foreground">{c.email}</p>
                    </div>
                    {corretoresSelecionados.includes(c.user_id) && (
                      <Badge variant="secondary">Selecionado</Badge>
                    )}
                  </label>
                ))}
                {corretoresDisponiveis.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-2">Nenhum corretor encontrado.</p>
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={isSaving}>Cancelar</Button>
            <Button onClick={handleSave} disabled={isSaving || !nomeTime.trim() || !gerenteSelecionado}>
              {isSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editingTeam ? 'Salvar alterações' : 'Criar time'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmar exclusão */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir time?</AlertDialogTitle>
            <AlertDialogDescription>
              O time e todos os vínculos de membros serão removidos permanentemente. As simulações dos corretores não serão afetadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { if (deleteTarget) { handleDelete(deleteTarget); setDeleteTarget(null); } }}
            >
              Sim, excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
