import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { getUserFriendlyError } from '@/lib/errorHandler';
import {
  Loader2, UserPlus, Trash2, KeyRound, ShieldBan, ShieldCheck,
  Users, UserCheck, UserX, Link2,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface CorretorRow {
  user_id: string;
  full_name: string;
  email: string;
  created_at: string;
  is_blocked: boolean;
  team_id: string | null;
  team_name: string | null;
  gerente_name: string | null;
  simulacoes_count: number;
}

interface TeamOption {
  id: string;
  nome: string;
  gerente_name: string;
}

export default function AdminCorretores() {
  const { toast } = useToast();

  const [corretores, setCorretores] = useState<CorretorRow[]>([]);
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busca, setBusca] = useState('');

  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const [vinculoTarget, setVinculoTarget] = useState<CorretorRow | null>(null);
  const [teamSelecionado, setTeamSelecionado] = useState('');
  const [isSavingVinculo, setIsSavingVinculo] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data: rolesData } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('role', 'corretor');

      if (!rolesData || rolesData.length === 0) {
        setCorretores([]);
        setIsLoading(false);
        return;
      }

      const corretorIds = rolesData.map(r => r.user_id);

      const { data: profilesData } = await supabase
        .from('profiles')
        .select('user_id, full_name, email, created_at, is_blocked')
        .in('user_id', corretorIds)
        .order('full_name');

      const { data: membersData } = await supabase
        .from('team_members')
        .select('user_id, team_id, role')
        .in('user_id', corretorIds)
        .eq('role', 'corretor');

      const { data: teamsData } = await supabase
        .from('teams')
        .select('id, nome')
        .order('nome');

      const { data: gerentesData } = await supabase
        .from('team_members')
        .select('team_id, user_id')
        .eq('role', 'gerente');

      const { data: gerentesProfiles } = await supabase
        .from('profiles')
        .select('user_id, full_name');

      const { data: simsData } = await supabase
        .from('simulacoes')
        .select('user_id')
        .in('user_id', corretorIds);

      const teamOptions: TeamOption[] = (teamsData || []).map(t => {
        const gerenteMember = (gerentesData || []).find(g => g.team_id === t.id);
        const gerenteProfile = gerenteMember
          ? (gerentesProfiles || []).find(p => p.user_id === gerenteMember.user_id)
          : null;
        return {
          id: t.id,
          nome: t.nome,
          gerente_name: gerenteProfile?.full_name || 'Sem gerente',
        };
      });
      setTeams(teamOptions);

      const rows: CorretorRow[] = (profilesData || []).map(p => {
        const member = (membersData || []).find(m => m.user_id === p.user_id);
        const team = member ? teamOptions.find(t => t.id === member.team_id) : null;
        const simCount = (simsData || []).filter(s => s.user_id === p.user_id).length;
        return {
          user_id: p.user_id,
          full_name: p.full_name,
          email: p.email,
          created_at: p.created_at,
          is_blocked: p.is_blocked ?? false,
          team_id: team?.id || null,
          team_name: team?.nome || null,
          gerente_name: team?.gerente_name || null,
          simulacoes_count: simCount,
        };
      });

      setCorretores(rows);
    } catch (error) {
      if (import.meta.env.DEV) console.error(error);
      toast({ title: 'Erro ao carregar corretores', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchData(); }, [fetchData]);

  async function handleCreateCorretor(e: React.FormEvent) {
    e.preventDefault();
    setIsCreating(true);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: {
          action: 'create',
          email: newEmail,
          password: newPassword,
          full_name: newFullName,
          role: 'corretor',
        },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'Corretor criado com sucesso!' });
      setCreateOpen(false);
      setNewFullName(''); setNewEmail(''); setNewPassword('');
      fetchData();
    } catch (error: any) {
      toast({ title: 'Erro ao criar corretor', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsCreating(false);
    }
  }

  const openVinculo = (corretor: CorretorRow) => {
    setVinculoTarget(corretor);
    setTeamSelecionado(corretor.team_id || '');
  };

  async function handleSaveVinculo() {
    if (!vinculoTarget) return;
    setIsSavingVinculo(true);
    try {
      await supabase
        .from('team_members')
        .delete()
        .eq('user_id', vinculoTarget.user_id)
        .eq('role', 'corretor');

      if (teamSelecionado && teamSelecionado !== 'sem-time') {
        await supabase.from('team_members').insert({
          team_id: teamSelecionado,
          user_id: vinculoTarget.user_id,
          role: 'corretor',
        });
      }

      toast({ title: teamSelecionado && teamSelecionado !== 'sem-time' ? 'Corretor vinculado ao time!' : 'Corretor desvinculado do time.' });
      setVinculoTarget(null);
      fetchData();
    } catch (error: any) {
      toast({ title: 'Erro ao salvar vínculo', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsSavingVinculo(false);
    }
  }

  async function handleResetPassword(userId: string) {
    setResettingUserId(userId);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'reset-password', user_id: userId },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'E-mail de recuperação enviado!' });
    } catch (error: any) {
      toast({ title: 'Erro ao resetar senha', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setResettingUserId(null);
    }
  }

  async function handleToggleBlock(userId: string, currentlyBlocked: boolean) {
    setTogglingUserId(userId);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'toggle-block', user_id: userId, is_blocked: !currentlyBlocked },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      setCorretores(prev => prev.map(u => u.user_id === userId ? { ...u, is_blocked: !currentlyBlocked } : u));
      toast({ title: !currentlyBlocked ? 'Corretor bloqueado!' : 'Corretor desbloqueado!' });
    } catch (error: any) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setTogglingUserId(null);
    }
  }

  async function handleDelete(userId: string) {
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'delete', user_id: userId },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      setCorretores(prev => prev.filter(u => u.user_id !== userId));
      toast({ title: 'Corretor excluído.' });
    } catch (error: any) {
      toast({ title: 'Erro ao excluir', description: getUserFriendlyError(error), variant: 'destructive' });
    }
  }

  const ativos = corretores.filter(c => !c.is_blocked).length;
  const bloqueados = corretores.filter(c => c.is_blocked).length;
  const semTime = corretores.filter(c => !c.team_id).length;

  const filtrados = corretores.filter(c =>
    c.full_name.toLowerCase().includes(busca.toLowerCase()) ||
    c.email.toLowerCase().includes(busca.toLowerCase()) ||
    (c.gerente_name || '').toLowerCase().includes(busca.toLowerCase()) ||
    (c.team_name || '').toLowerCase().includes(busca.toLowerCase())
  );

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <>
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total', value: corretores.length, icon: <Users className="h-4 w-4" />, color: 'text-primary bg-primary/10' },
          { label: 'Ativos', value: ativos, icon: <UserCheck className="h-4 w-4" />, color: 'text-emerald-600 bg-emerald-100' },
          { label: 'Bloqueados', value: bloqueados, icon: <UserX className="h-4 w-4" />, color: 'text-red-500 bg-red-100' },
          { label: 'Sem time', value: semTime, icon: <Link2 className="h-4 w-4" />, color: 'text-amber-500 bg-amber-100' },
        ].map(s => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`flex h-9 w-9 items-center justify-center rounded-lg flex-shrink-0 ${s.color}`}>
                {s.icon}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-xl font-bold leading-tight">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-4 mb-4">
        <Input
          placeholder="Buscar por nome, e-mail, gerente ou time…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="max-w-sm"
        />
        <Button onClick={() => setCreateOpen(true)} className="gap-2">
          <UserPlus className="h-4 w-4" />
          Novo Corretor
        </Button>
      </div>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="font-semibold">Nome</TableHead>
                <TableHead className="font-semibold">E-mail</TableHead>
                <TableHead className="font-semibold">Gerente / Time</TableHead>
                <TableHead className="font-semibold">Simulações</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Cadastro</TableHead>
                <TableHead className="text-right font-semibold">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtrados.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    Nenhum corretor encontrado.
                  </TableCell>
                </TableRow>
              )}
              {filtrados.map(corretor => (
                <TableRow key={corretor.user_id} className="hover:bg-muted/30">
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                        {corretor.full_name.split(' ').slice(0, 2).map((n: string) => n[0]).join('').toUpperCase()}
                      </div>
                      <span className="font-medium">{corretor.full_name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{corretor.email}</TableCell>
                  <TableCell>
                    {corretor.team_name ? (
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">{corretor.gerente_name}</span>
                        <span className="text-xs text-muted-foreground">{corretor.team_name}</span>
                      </div>
                    ) : (
                      <Badge variant="outline" className="text-xs text-amber-500 border-amber-500/50">
                        Sem vínculo
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {corretor.simulacoes_count}
                  </TableCell>
                  <TableCell>
                    {corretor.is_blocked ? (
                      <Badge variant="destructive" className="text-xs">Bloqueado</Badge>
                    ) : (
                      <Badge className="text-xs bg-emerald-100 text-emerald-700 border-0 hover:bg-emerald-100">Ativo</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {format(new Date(corretor.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openVinculo(corretor)}
                        title="Vincular ao time / gerente"
                      >
                        <Link2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleResetPassword(corretor.user_id)}
                        disabled={resettingUserId === corretor.user_id}
                        title="Resetar Senha"
                      >
                        {resettingUserId === corretor.user_id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <KeyRound className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleBlock(corretor.user_id, corretor.is_blocked)}
                        disabled={togglingUserId === corretor.user_id}
                        title={corretor.is_blocked ? 'Desbloquear' : 'Bloquear'}
                        className={corretor.is_blocked ? 'text-green-600 hover:text-green-600' : 'text-amber-500 hover:text-amber-500'}
                      >
                        {togglingUserId === corretor.user_id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : corretor.is_blocked
                            ? <ShieldCheck className="h-4 w-4" />
                            : <ShieldBan className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(corretor.user_id)}
                        title="Excluir"
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Modal Vincular Gerente/Time */}
      <Dialog open={!!vinculoTarget} onOpenChange={(open) => { if (!open) setVinculoTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vincular ao Time</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">Corretor</p>
              <p className="font-medium">{vinculoTarget?.full_name}</p>
            </div>
            <div className="space-y-2">
              <Label>Time / Gerente</Label>
              <Select value={teamSelecionado} onValueChange={setTeamSelecionado}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um time" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sem-time">
                    Sem vínculo (remover do time)
                  </SelectItem>
                  {teams.map(t => (
                    <SelectItem key={t.id} value={t.id}>
                      <span>
                        {t.nome}
                        {' — '}
                        {t.gerente_name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {teams.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Nenhum time cadastrado. Crie um time na aba "Times" primeiro.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVinculoTarget(null)} disabled={isSavingVinculo}>
              Cancelar
            </Button>
            <Button onClick={handleSaveVinculo} disabled={isSavingVinculo}>
              {isSavingVinculo && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar Vínculo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Novo Corretor */}
      <Dialog open={createOpen} onOpenChange={(open) => { if (!isCreating) setCreateOpen(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo Corretor</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCorretor} className="space-y-4">
            <div className="space-y-2">
              <Label>Nome Completo *</Label>
              <Input value={newFullName} onChange={(e) => setNewFullName(e.target.value)} required placeholder="Nome do corretor" />
            </div>
            <div className="space-y-2">
              <Label>E-mail *</Label>
              <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required placeholder="email@exemplo.com" />
            </div>
            <div className="space-y-2">
              <Label>Senha *</Label>
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={6} placeholder="Mínimo 6 caracteres" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={isCreating}>Cancelar</Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Cadastrar Corretor
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmar exclusão */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir corretor?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação é irreversível. O corretor perderá acesso ao sistema e será removido do seu time.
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
