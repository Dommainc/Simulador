import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Loader2, UserPlus, Trash2, KeyRound, ShieldBan, ShieldCheck, Users, UserCheck, UserX, ShieldAlert } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getUserFriendlyError } from '@/lib/errorHandler';
import { useAuth } from '@/contexts/AuthContext';

interface UserRow {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  created_at: string;
  is_blocked: boolean;
  is_aprovador: boolean;
  /** Time no CVCRM. Define quais pre-cadastros o gerente enxerga. */
  cvcrm_idtime: string | null;
  cvcrm_time_nome: string | null;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  gerente: 'Gerente',
  corretor: 'Corretor',
};

/**
 * Extrai a mensagem que a edge function devolveu no corpo.
 *
 * Em respostas não-2xx o supabase-js entrega um FunctionsHttpError e descarta o
 * corpo — `data` vem nulo. Sem isto, uma recusa explicada ("é o único
 * administrador ativo") chegaria ao admin como "Operação falhou. Tente novamente."
 */
async function mensagemDoServidor(error: any): Promise<string | null> {
  try {
    const resposta = error?.context;
    if (resposta && typeof resposta.json === 'function') {
      const corpo = await resposta.clone().json();
      if (typeof corpo?.error === 'string') return corpo.error;
    }
  } catch {
    // Corpo ausente ou não-JSON: cai no tratamento genérico do chamador.
  }
  return null;
}

export default function AdminUsuarios() {
  const { toast } = useToast();
  const { user: usuarioAtual } = useAuth();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [salvandoPapel, setSalvandoPapel] = useState<string | null>(null);
  const [salvandoAprovador, setSalvandoAprovador] = useState<string | null>(null);
  const [timesCvcrm, setTimesCvcrm] = useState<{ idtime: string; nome: string; corretores: number }[]>([]);
  const [carregandoTimes, setCarregandoTimes] = useState(false);
  const [salvandoTime, setSalvandoTime] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState('gerente');

  useEffect(() => { fetchUsers(); }, []);

  async function fetchUsers() {
    try {
      const { data: profiles } = await supabase.from('profiles').select('*').order('full_name');
      const { data: roles } = await supabase.from('user_roles').select('*');

      const merged: UserRow[] = (profiles || []).map((p) => {
        const userRole = (roles || []).find((r) => r.user_id === p.user_id);
        return {
          user_id: p.user_id,
          full_name: p.full_name,
          email: p.email,
          role: userRole?.role || 'corretor',
          created_at: p.created_at,
          is_blocked: p.is_blocked ?? false,
          is_aprovador: p.is_aprovador ?? false,
          cvcrm_idtime: p.cvcrm_idtime ?? null,
          cvcrm_time_nome: p.cvcrm_time_nome ?? null,
        };
      }).filter((u) => u.role === 'admin' || u.role === 'gerente');

      setUsers(merged);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error fetching users:', error);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setIsCreating(true);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'create', email: newEmail, password: newPassword, full_name: newFullName, role: newRole },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'Usuário criado com sucesso!' });
      setDialogOpen(false);
      setNewEmail(''); setNewPassword(''); setNewFullName(''); setNewRole('corretor');
      await fetchUsers();
    } catch (error: any) {
      toast({ title: 'Erro ao criar usuário', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsCreating(false);
    }
  }

  /**
   * Passa pela edge function em vez de gravar direto em `user_roles`.
   *
   * A escrita direta funcionava (a policy "Admins can manage roles" permite), mas
   * contornava as travas de último-administrador e auto-rebaixamento que só existem
   * no servidor. Havia dois caminhos para a mesma operação, e o do servidor —
   * a ação `update-role` — estava sem nenhum chamador.
   */
  async function handleRoleChange(userId: string, role: string) {
    const anterior = users.find((u) => u.user_id === userId)?.role;
    if (anterior === role) return;

    setSalvandoPapel(userId);
    // Otimista, com reversão: o select já mudou visualmente ao ser clicado.
    setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, role } : u)));
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'update-role', user_id: userId, role },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'Perfil atualizado!' });
    } catch (error: any) {
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, role: anterior ?? u.role } : u)));
      const doServidor = await mensagemDoServidor(error);
      toast({
        title: 'Erro ao atualizar',
        description: doServidor ?? getUserFriendlyError(error),
        variant: 'destructive',
        duration: 6000,
      });
    } finally {
      setSalvandoPapel(null);
    }
  }

  async function handleDeleteUser(userId: string) {
    if (!confirm('Tem certeza que deseja excluir este usuário? Esta ação é irreversível.')) return;
    try {
      const response = await supabase.functions.invoke('admin-users', { body: { action: 'delete', user_id: userId } });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      setUsers((prev) => prev.filter((u) => u.user_id !== userId));
      toast({ title: 'Usuário excluído!' });
    } catch (error: any) {
      const doServidor = await mensagemDoServidor(error);
      toast({
        title: 'Erro ao excluir',
        description: doServidor ?? getUserFriendlyError(error),
        variant: 'destructive',
        duration: 6000,
      });
    }
  }

  async function handleResetPassword(userId: string) {
    setResettingUserId(userId);
    try {
      const response = await supabase.functions.invoke('admin-users', { body: { action: 'reset-password', user_id: userId } });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'E-mail de recuperação enviado!', description: 'O usuário receberá um link para redefinir a senha.' });
    } catch (error: any) {
      toast({ title: 'Erro ao resetar senha', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setResettingUserId(null);
    }
  }

  async function handleToggleBlock(userId: string, currentlyBlocked: boolean) {
    const newState = !currentlyBlocked;
    if (!confirm(`Tem certeza que deseja ${newState ? 'bloquear' : 'desbloquear'} este usuário?`)) return;
    setTogglingUserId(userId);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'toggle-block', user_id: userId, is_blocked: newState },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, is_blocked: newState } : u)));
      toast({ title: newState ? 'Usuário bloqueado!' : 'Usuário desbloqueado!' });
    } catch (error: any) {
      const doServidor = await mensagemDoServidor(error);
      toast({
        title: 'Erro',
        description: doServidor ?? getUserFriendlyError(error),
        variant: 'destructive',
        duration: 6000,
      });
    } finally {
      setTogglingUserId(null);
    }
  }

  // Times do CVCRM para o seletor. Vem da edge function porque a rota de
  // listagem de times do CVCRM devolve 405 — os times sao derivados do cadastro
  // de corretores, que traz idtime em cada registro.
  const carregarTimes = useCallback(async () => {
    setCarregandoTimes(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('cv-crm-sync', {
        body: { action: 'listar-times' },
        headers: session?.access_token ? { Authorization: 'Bearer ' + session.access_token } : {},
      });
      if (error) throw error;
      setTimesCvcrm((data as any)?.times ?? []);
    } catch {
      // Sem a lista, o seletor fica vazio e o admin percebe — nao vale interromper
      // o carregamento da pagina inteira por causa disso.
      setTimesCvcrm([]);
    } finally {
      setCarregandoTimes(false);
    }
  }, []);

  useEffect(() => { carregarTimes(); }, [carregarTimes]);

  /**
   * Gerentes nao existem como corretores no CVCRM (sao "usuarios" do time, e esse
   * cadastro nao traz e-mail), entao a sincronizacao por e-mail nao alcanca eles.
   * O time e atribuido aqui, a mao, e a regra de acesso ao pre-cadastro usa esse
   * valor para liberar os pre-cadastros da equipe.
   */
  async function salvarTimeGerente(userId: string, valor: string) {
    const semTime = valor === 'sem-time';
    const time = timesCvcrm.find((t) => t.idtime === valor);
    setSalvandoTime(userId);
    try {
      // Confere linhas afetadas: UPDATE barrado por RLS casa com zero linhas e
      // não gera erro, o que faria a tela confirmar um salvamento que não houve.
      const { data: atualizados, error } = await supabase
        .from('profiles')
        .update({
          cvcrm_idtime: semTime ? null : valor,
          cvcrm_time_nome: semTime ? null : (time?.nome ?? null),
        })
        .eq('user_id', userId)
        .select('user_id');
      if (error) throw error;
      if (!atualizados || atualizados.length === 0) {
        throw new Error('Nenhum registro foi alterado — verifique se sua conta tem permissão de administrador.');
      }
      setUsers((prev) => prev.map((u) => u.user_id === userId
        ? { ...u, cvcrm_idtime: semTime ? null : valor, cvcrm_time_nome: semTime ? null : (time?.nome ?? null) }
        : u));
      toast({ title: semTime ? 'Time removido' : 'Time vinculado ao gerente' });
    } catch (error: any) {
      toast({ title: 'Erro ao vincular time', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvandoTime(null);
    }
  }

  /**
   * Aprovador lê TODAS as simulações da base — é o que a policy simulacoes_select
   * concede, sem recorte de time. Como isso alcança dado pessoal de cliente
   * (nome, CPF, RG, renda em `dados_completos`), conceder passa por confirmação;
   * revogar não, que é o lado seguro.
   */
  async function toggleAprovador(userId: string, newValue: boolean) {
    const alvo = users.find((u) => u.user_id === userId);
    if (newValue && !confirm(
      `Conceder permissão de aprovador a ${alvo?.full_name ?? 'este usuário'}?\n\n` +
      'O aprovador passa a enxergar todas as simulações do sistema, incluindo os ' +
      'dados pessoais dos clientes de qualquer time.'
    )) return;

    setSalvandoAprovador(userId);
    try {
      // Sem conferir as linhas afetadas, uma REVOGAÇÃO de aprovador barrada pelo
      // RLS apareceria como concluída e a permissão continuaria de pé.
      const { data: atualizados, error } = await supabase
        .from('profiles')
        .update({ is_aprovador: newValue })
        .eq('user_id', userId)
        .select('user_id');
      if (error) throw error;
      if (!atualizados || atualizados.length === 0) {
        throw new Error('Nenhum registro foi alterado — verifique se sua conta tem permissão de administrador.');
      }
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, is_aprovador: newValue } : u)));
      toast({ title: newValue ? 'Usuário marcado como aprovador' : 'Permissão de aprovador removida' });
    } catch (error: any) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvandoAprovador(null);
    }
  }

  const ativos = users.filter(u => !u.is_blocked).length;
  const bloqueados = users.filter(u => u.is_blocked).length;
  const admins = users.filter(u => u.role === 'admin').length;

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
          { label: 'Total', value: users.length, icon: <Users className="h-4 w-4" />, color: 'text-primary bg-primary/10' },
          { label: 'Ativos', value: ativos, icon: <UserCheck className="h-4 w-4" />, color: 'text-emerald-600 bg-emerald-100' },
          { label: 'Bloqueados', value: bloqueados, icon: <UserX className="h-4 w-4" />, color: 'text-red-500 bg-red-100' },
          { label: 'Administradores', value: admins, icon: <ShieldAlert className="h-4 w-4" />, color: 'text-purple-600 bg-purple-100' },
        ].map((s) => (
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
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{users.length} usuário(s) cadastrado(s)</p>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <UserPlus className="h-4 w-4" />
              Novo Usuário
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cadastrar Novo Usuário</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div className="space-y-2">
                <Label>Nome Completo *</Label>
                <Input value={newFullName} onChange={(e) => setNewFullName(e.target.value)} required placeholder="Nome do usuário" />
              </div>
              <div className="space-y-2">
                <Label>E-mail *</Label>
                <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required placeholder="email@exemplo.com" />
              </div>
              <div className="space-y-2">
                <Label>Senha *</Label>
                {/* 8 e o minimo aceito pelo schema da edge function. Com 6 aqui, a
                    tela aprovava a senha e o servidor recusava com "Dados inválidos". */}
                <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} placeholder="Mínimo 8 caracteres" />
              </div>
              <div className="space-y-2">
                <Label>Perfil de Acesso</Label>
                <Select value={newRole} onValueChange={setNewRole}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gerente">Gerente</SelectItem>
                    <SelectItem value="admin">Administrador</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full gap-2" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Cadastrar Usuário
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="font-semibold">Nome</TableHead>
                <TableHead className="font-semibold">E-mail</TableHead>
                <TableHead className="font-semibold">Perfil</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Time no CVCRM</TableHead>
                <TableHead className="font-semibold">Aprovador</TableHead>
                <TableHead className="font-semibold">Cadastro</TableHead>
                <TableHead className="text-right font-semibold">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    Nenhum usuário cadastrado
                  </TableCell>
                </TableRow>
              ) : users.map((user) => {
                // O servidor recusa de todo jeito; desabilitar aqui evita o clique
                // que só produz erro e deixa a regra visível antes da tentativa.
                const ehMinhaConta = user.user_id === usuarioAtual?.id;
                return (
                <TableRow key={user.user_id} className="hover:bg-muted/30">
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary flex-shrink-0">
                        {user.full_name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                      </div>
                      <span className="font-medium">{user.full_name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">{user.email}</TableCell>
                  <TableCell>
                    <Select
                      value={user.role}
                      onValueChange={(val) => handleRoleChange(user.user_id, val)}
                      disabled={ehMinhaConta || salvandoPapel === user.user_id}
                    >
                      <SelectTrigger
                        className="w-36 h-8 text-xs"
                        title={ehMinhaConta ? 'Você não pode alterar o próprio perfil de acesso' : undefined}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gerente">Gerente</SelectItem>
                        <SelectItem value="admin">Administrador</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {user.is_blocked ? (
                      <Badge variant="destructive" className="text-xs">Bloqueado</Badge>
                    ) : (
                      <Badge className="text-xs bg-emerald-100 text-emerald-700 border-0 hover:bg-emerald-100">Ativo</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {user.role === 'gerente' ? (
                      <Select
                        value={user.cvcrm_idtime ?? 'sem-time'}
                        onValueChange={(v) => salvarTimeGerente(user.user_id, v)}
                        disabled={salvandoTime === user.user_id || carregandoTimes}
                      >
                        <SelectTrigger className="h-8 w-56 text-xs">
                          <SelectValue placeholder={carregandoTimes ? 'Carregando…' : 'Selecione o time'} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sem-time">Sem time</SelectItem>
                          {timesCvcrm.map((t) => (
                            <SelectItem key={t.idtime} value={t.idtime}>
                              {t.nome} ({t.corretores})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={user.is_aprovador}
                      onCheckedChange={(v) => toggleAprovador(user.user_id, v)}
                      disabled={salvandoAprovador === user.user_id}
                      aria-label="Aprovador"
                    />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {format(new Date(user.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0"
                        onClick={() => handleResetPassword(user.user_id)}
                        disabled={resettingUserId === user.user_id} title="Resetar Senha">
                        {resettingUserId === user.user_id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <KeyRound className="h-4 w-4" />}
                      </Button>
                      <Button variant="ghost" size="sm" className={`h-8 w-8 p-0 ${user.is_blocked ? 'text-emerald-600 hover:text-emerald-600' : 'text-amber-500 hover:text-amber-500'}`}
                        onClick={() => handleToggleBlock(user.user_id, user.is_blocked)}
                        disabled={togglingUserId === user.user_id || (ehMinhaConta && !user.is_blocked)}
                        title={ehMinhaConta && !user.is_blocked
                          ? 'Você não pode bloquear a própria conta'
                          : user.is_blocked ? 'Desbloquear Usuário' : 'Bloquear Usuário'}>
                        {togglingUserId === user.user_id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : user.is_blocked ? <ShieldCheck className="h-4 w-4" /> : <ShieldBan className="h-4 w-4" />}
                      </Button>
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                        onClick={() => handleDeleteUser(user.user_id)}
                        disabled={ehMinhaConta}
                        title={ehMinhaConta ? 'Você não pode excluir a própria conta' : 'Excluir Usuário'}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
