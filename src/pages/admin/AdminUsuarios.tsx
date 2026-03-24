import { useState, useEffect } from 'react';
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
import { useToast } from '@/hooks/use-toast';
import { Loader2, UserPlus, Trash2, KeyRound, ShieldBan, ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getUserFriendlyError } from '@/lib/errorHandler';

interface UserRow {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
  created_at: string;
  is_blocked: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  gerente: 'Gerente',
  corretor: 'Corretor',
};

export default function AdminUsuarios() {
  const { toast } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState('gerente');

  useEffect(() => {
    fetchUsers();
  }, []);

  async function fetchUsers() {
    try {
      const { data: profiles } = await supabase
        .from('profiles')
        .select('*')
        .order('full_name');

      const { data: roles } = await supabase
        .from('user_roles')
        .select('*');

      const merged: UserRow[] = (profiles || []).map((p) => {
        const userRole = (roles || []).find((r) => r.user_id === p.user_id);
        return {
          user_id: p.user_id,
          full_name: p.full_name,
          email: p.email,
          role: userRole?.role || 'corretor',
          created_at: p.created_at,
          is_blocked: (p as any).is_blocked ?? false,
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
        body: {
          action: 'create',
          email: newEmail,
          password: newPassword,
          full_name: newFullName,
          role: newRole,
        },
      });

      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);

      toast({ title: 'Usuário criado com sucesso!' });
      setDialogOpen(false);
      setNewEmail('');
      setNewPassword('');
      setNewFullName('');
      setNewRole('corretor');
      await fetchUsers();
    } catch (error: any) {
      toast({
        title: 'Erro ao criar usuário',
        description: getUserFriendlyError(error),
        variant: 'destructive',
      });
    } finally {
      setIsCreating(false);
    }
  }

  async function handleRoleChange(userId: string, role: string) {
    try {
      const { error } = await supabase
        .from('user_roles')
        .update({ role } as any)
        .eq('user_id', userId);

      if (error) throw error;

      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, role } : u))
      );
      toast({ title: 'Perfil atualizado!' });
    } catch (error: any) {
      toast({
        title: 'Erro ao atualizar',
        description: getUserFriendlyError(error),
        variant: 'destructive',
      });
    }
  }

  async function handleDeleteUser(userId: string) {
    if (!confirm('Tem certeza que deseja excluir este usuário? Esta ação é irreversível.')) return;

    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'delete', user_id: userId },
      });

      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);

      setUsers((prev) => prev.filter((u) => u.user_id !== userId));
      toast({ title: 'Usuário excluído!' });
    } catch (error: any) {
      toast({
        title: 'Erro ao excluir',
        description: getUserFriendlyError(error),
        variant: 'destructive',
      });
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

      toast({ title: 'E-mail de recuperação enviado!', description: 'O usuário receberá um link para redefinir a senha.' });
    } catch (error: any) {
      toast({
        title: 'Erro ao resetar senha',
        description: getUserFriendlyError(error),
        variant: 'destructive',
      });
    } finally {
      setResettingUserId(null);
    }
  }

  async function handleToggleBlock(userId: string, currentlyBlocked: boolean) {
    const newState = !currentlyBlocked;
    const actionLabel = newState ? 'bloquear' : 'desbloquear';

    if (!confirm(`Tem certeza que deseja ${actionLabel} este usuário?`)) return;

    setTogglingUserId(userId);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'toggle-block', user_id: userId, is_blocked: newState },
      });

      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);

      setUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, is_blocked: newState } : u))
      );
      toast({ title: newState ? 'Usuário bloqueado!' : 'Usuário desbloqueado!' });
    } catch (error: any) {
      toast({
        title: `Erro ao ${actionLabel}`,
        description: getUserFriendlyError(error),
        variant: 'destructive',
      });
    } finally {
      setTogglingUserId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {users.length} usuário(s) cadastrado(s)
        </p>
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
                <Input
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  required
                  placeholder="Nome do usuário"
                />
              </div>
              <div className="space-y-2">
                <Label>E-mail *</Label>
                <Input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                  placeholder="email@exemplo.com"
                />
              </div>
              <div className="space-y-2">
                <Label>Senha *</Label>
                <Input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  placeholder="Mínimo 6 caracteres"
                />
              </div>
              <div className="space-y-2">
                <Label>Perfil de Acesso</Label>
                <Select value={newRole} onValueChange={setNewRole}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="corretor">Corretor</SelectItem>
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

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>E-mail</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Cadastro</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.user_id}>
                  <TableCell className="font-medium">{user.full_name}</TableCell>
                  <TableCell className="text-muted-foreground">{user.email}</TableCell>
                  <TableCell>
                    <Select
                      value={user.role}
                      onValueChange={(val) => handleRoleChange(user.user_id, val)}
                    >
                      <SelectTrigger className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="corretor">Corretor</SelectItem>
                        <SelectItem value="gerente">Gerente</SelectItem>
                        <SelectItem value="admin">Administrador</SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {user.is_blocked ? (
                      <Badge variant="destructive" className="text-xs">Bloqueado</Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs border-success/50 text-success">Ativo</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {format(new Date(user.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleResetPassword(user.user_id)}
                        disabled={resettingUserId === user.user_id}
                        title="Resetar Senha"
                      >
                        {resettingUserId === user.user_id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <KeyRound className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleBlock(user.user_id, user.is_blocked)}
                        disabled={togglingUserId === user.user_id}
                        title={user.is_blocked ? 'Desbloquear Usuário' : 'Bloquear Usuário'}
                        className={user.is_blocked ? 'text-success hover:text-success' : 'text-warning hover:text-warning'}
                      >
                        {togglingUserId === user.user_id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : user.is_blocked ? (
                          <ShieldCheck className="h-4 w-4" />
                        ) : (
                          <ShieldBan className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteUser(user.user_id)}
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
    </div>
  );
}
