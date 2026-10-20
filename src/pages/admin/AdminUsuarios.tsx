import { useState, useEffect, useCallback, useMemo } from 'react';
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
import { Loader2, UserPlus, Trash2, KeyRound, MailPlus, ShieldBan, ShieldCheck, Users, UserCheck, UserX, ShieldAlert } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getUserFriendlyError } from '@/lib/errorHandler';
import { useAuth } from '@/contexts/AuthContext';
import { PERMISSOES_SENSIVEIS, type Permissao } from '@/lib/permissoes';

interface UserRow {
  user_id: string;
  full_name: string;
  email: string;
  created_at: string;
  is_blocked: boolean;
  perfil_id: string | null;
  /**
   * Aprova mesmo sem o perfil conceder. Existe ao lado da permissão de perfil,
   * não em troca dela: dá a UMA pessoa sem mudar o perfil dela — ver
   * pode_aprovar() na migration da etapa 3.
   */
  is_aprovador: boolean;
  /** Recebe o e-mail de simulação enviada para aprovação. Só vale para quem pode aprovar. */
  recebe_aviso_aprovacao: boolean;
  /** Time no CVCRM. Define quais simulações e pré-cadastros quem acompanha time enxerga. */
  cvcrm_idtime: string | null;
  cvcrm_time_nome: string | null;
}

interface PerfilAcesso {
  id: string;
  nome: string;
  permissoes_fixas: boolean;
  permissoes: Set<string>;
}

/**
 * Extrai a mensagem que a edge function devolveu no corpo.
 *
 * Em respostas não-2xx o supabase-js entrega um FunctionsHttpError e descarta o
 * corpo — `data` vem nulo. Sem isto, uma recusa explicada ("é a única conta capaz
 * de gerenciar usuários") chegaria como "Operação falhou. Tente novamente."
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

/**
 * Usuários de sistema — todos fora do perfil Corretor, que tem aba própria.
 *
 * O que cada pessoa pode fazer vem do perfil atribuído aqui; o que cada perfil
 * permite é montado na aba Perfis.
 */
export default function AdminUsuarios() {
  const { toast } = useToast();
  const { user: usuarioAtual, can } = useAuth();
  const podeAtribuirPerfil = can('usuarios.atribuir_perfil');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [perfis, setPerfis] = useState<Map<string, PerfilAcesso>>(new Map());
  const [rotulos, setRotulos] = useState<Map<string, string>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  // Quem nunca fez login (nenhuma senha própria ainda) recebe "Enviar 1º
  // acesso" em vez de "Redefinir senha" — não existe senha nenhuma para
  // "resetar" ainda, a conta nasce com uma aleatória que ninguém conhece.
  const [nuncaAcessou, setNuncaAcessou] = useState<Set<string>>(new Set());
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [salvandoPerfil, setSalvandoPerfil] = useState<string | null>(null);
  const [salvandoAprovador, setSalvandoAprovador] = useState<string | null>(null);
  const [salvandoAviso, setSalvandoAviso] = useState<string | null>(null);
  const [timesCvcrm, setTimesCvcrm] = useState<{ idtime: string; nome: string; corretores: number }[]>([]);
  const [carregandoTimes, setCarregandoTimes] = useState(false);
  const [salvandoTime, setSalvandoTime] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPerfilId, setNewPerfilId] = useState('');

  const fetchUsers = useCallback(async () => {
    try {
      const [contas, vinculos, perfisRes, concessoes, catalogo] = await Promise.all([
        supabase
          .from('profiles')
          .select('user_id, full_name, email, created_at, is_blocked, is_aprovador, recebe_aviso_aprovacao, cvcrm_idtime, cvcrm_time_nome')
          .order('full_name'),
        supabase.from('usuario_perfil').select('user_id, perfil_id'),
        supabase.from('perfis_acesso').select('id, nome, permissoes_fixas'),
        supabase.from('perfil_permissoes').select('perfil_id, permissao'),
        supabase.from('permissoes').select('chave, rotulo'),
      ]);

      const falha = contas.error ?? vinculos.error ?? perfisRes.error ?? concessoes.error ?? catalogo.error;
      if (falha) throw falha;

      const mapaPerfis = new Map<string, PerfilAcesso>();
      for (const p of perfisRes.data ?? []) {
        mapaPerfis.set(p.id, { id: p.id, nome: p.nome, permissoes_fixas: p.permissoes_fixas, permissoes: new Set() });
      }
      for (const c of concessoes.data ?? []) {
        mapaPerfis.get(c.perfil_id)?.permissoes.add(c.permissao);
      }

      const perfilDe = new Map((vinculos.data ?? []).map((v) => [v.user_id, v.perfil_id]));

      // Conta sem perfil nenhum aparece aqui, para poder ser corrigida.
      const doSistema: UserRow[] = (contas.data ?? [])
        .map((p) => ({
          user_id: p.user_id,
          full_name: p.full_name,
          email: p.email,
          created_at: p.created_at,
          is_blocked: p.is_blocked ?? false,
          perfil_id: perfilDe.get(p.user_id) ?? null,
          is_aprovador: p.is_aprovador ?? false,
          recebe_aviso_aprovacao: p.recebe_aviso_aprovacao ?? true,
          cvcrm_idtime: p.cvcrm_idtime ?? null,
          cvcrm_time_nome: p.cvcrm_time_nome ?? null,
        }))
        .filter((u) => !u.perfil_id || !mapaPerfis.get(u.perfil_id)?.permissoes_fixas);

      setPerfis(mapaPerfis);
      setRotulos(new Map((catalogo.data ?? []).map((c) => [c.chave, c.rotulo])));
      setUsers(doSistema);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error fetching users:', error);
      toast({ title: 'Erro ao carregar usuários', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  const fetchAcessos = useCallback(async () => {
    try {
      const response = await supabase.functions.invoke('admin-users', { body: { action: 'listar-acessos' } });
      if (response.error || response.data?.error) return; // não crítico: some sem o rótulo especial
      const acessos = (response.data?.acessos ?? {}) as Record<string, string | null>;
      setNuncaAcessou(new Set(Object.entries(acessos).filter(([, ultimo]) => !ultimo).map(([id]) => id)));
    } catch {
      // Sem a lista, todo mundo fica com o rótulo padrão "Redefinir senha".
    }
  }, []);

  useEffect(() => { fetchUsers(); fetchAcessos(); }, [fetchUsers, fetchAcessos]);

  // Só perfis personalizáveis podem ser atribuídos aqui. Levar alguém para o
  // perfil Corretor é trabalho da sincronização com o CVCRM, não desta tela.
  const perfisDoSistema = useMemo(
    () => [...perfis.values()]
      .filter((p) => !p.permissoes_fixas)
      .sort((a, b) => a.permissoes.size - b.permissoes.size || a.nome.localeCompare(b.nome, 'pt-BR')),
    [perfis]
  );

  useEffect(() => {
    if (newPerfilId || perfisDoSistema.length === 0) return;
    // Sugestão inicial: um perfil com a forma de "acompanha o time" (a mesma
    // regra usada em toda a tela para decidir quem vê o seletor de time) —
    // não um nome fixo, que a aba Perfis existe justamente para poder trocar.
    const pareceAcompanharTime = (p: PerfilAcesso) =>
      p.permissoes.has('simulacoes.ver_do_time') &&
      !p.permissoes.has('simulacoes.ver_todas') &&
      !p.permissoes.has('simulacoes.gerenciar_todas');
    setNewPerfilId((perfisDoSistema.find(pareceAcompanharTime) ?? perfisDoSistema[0]).id);
  }, [perfisDoSistema, newPerfilId]);

  const concede = useCallback(
    (perfilId: string | null, permissao: Permissao) =>
      !!perfilId && (perfis.get(perfilId)?.permissoes.has(permissao) ?? false),
    [perfis]
  );

  /** O time só faz diferença para quem acompanha o time sem ver todas as simulações. */
  const acompanhaTime = useCallback(
    (perfilId: string | null) =>
      concede(perfilId, 'simulacoes.ver_do_time') &&
      !concede(perfilId, 'simulacoes.ver_todas') &&
      !concede(perfilId, 'simulacoes.gerenciar_todas'),
    [concede]
  );

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setIsCreating(true);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'create', email: newEmail, password: newPassword, full_name: newFullName, perfil_id: newPerfilId },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'Usuário criado com sucesso!' });
      setDialogOpen(false);
      setNewEmail(''); setNewPassword(''); setNewFullName('');
      await fetchUsers();
    } catch (error: any) {
      const doServidor = await mensagemDoServidor(error);
      toast({ title: 'Erro ao criar usuário', description: doServidor ?? getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsCreating(false);
    }
  }

  /**
   * Passa pela edge function, e não por escrita direta em usuario_perfil, porque
   * é lá que ficam as travas com mensagem clara (a própria conta, a última pessoa
   * capaz de gerenciar usuários). O banco repete a segunda como rede de segurança.
   */
  async function handlePerfilChange(userId: string, perfilId: string) {
    const alvo = users.find((u) => u.user_id === userId);
    const anterior = alvo?.perfil_id ?? null;
    if (!alvo || anterior === perfilId) return;
    const novo = perfis.get(perfilId);

    // Mesmo critério da aba Perfis: passar a alcançar dado pessoal de cliente ou o
    // controle de acesso passa por confirmação. Perder, não — é o lado seguro.
    const ganhas = PERMISSOES_SENSIVEIS.filter((p) => concede(perfilId, p) && !concede(anterior, p));
    if (ganhas.length > 0 && !confirm(
      `Mudar ${alvo.full_name} para o perfil "${novo?.nome ?? ''}"?\n\n` +
      'Com ele, a pessoa passa a poder:\n' +
      ganhas.map((p) => `• ${rotulos.get(p) ?? p}`).join('\n')
    )) return;

    setSalvandoPerfil(userId);
    // Otimista, com reversão: o select já mudou visualmente ao ser clicado.
    setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, perfil_id: perfilId } : u)));
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: { action: 'assign-profile', user_id: userId, perfil_id: perfilId },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);
      toast({ title: 'Perfil atualizado!', description: `${alvo.full_name} agora é ${novo?.nome ?? ''}.` });
    } catch (error: any) {
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, perfil_id: anterior } : u)));
      const doServidor = await mensagemDoServidor(error);
      toast({
        title: 'Erro ao atualizar',
        description: doServidor ?? getUserFriendlyError(error),
        variant: 'destructive',
        duration: 6000,
      });
    } finally {
      setSalvandoPerfil(null);
    }
  }

  /**
   * Aprovar dado por pessoa, ao lado da permissão de perfil — não em troca dela
   * (ver pode_aprovar() na migration da etapa 3). Escreve direto na tabela, como
   * o time no CVCRM logo abaixo: não é uma troca de perfil, não precisa da edge
   * function.
   *
   * Alcança dado pessoal de cliente de qualquer time, então conceder passa por
   * confirmação; revogar não, que é o lado seguro.
   */
  async function toggleAprovador(userId: string, novoValor: boolean) {
    const alvo = users.find((u) => u.user_id === userId);
    if (novoValor && !confirm(
      `Conceder permissão de aprovador a ${alvo?.full_name ?? 'este usuário'}?\n\n` +
      'Passa a enxergar e decidir sobre todas as simulações do sistema, incluindo os ' +
      'dados pessoais dos clientes de qualquer time — independentemente do perfil dela.'
    )) return;

    setSalvandoAprovador(userId);
    try {
      // Confere linhas afetadas: UPDATE barrado por RLS casa com zero linhas e
      // não gera erro, o que faria a tela confirmar um salvamento que não houve.
      const { data: atualizados, error } = await supabase
        .from('profiles')
        .update({ is_aprovador: novoValor })
        .eq('user_id', userId)
        .select('user_id');
      if (error) throw error;
      if (!atualizados || atualizados.length === 0) {
        throw new Error('Nenhum registro foi alterado — verifique se sua conta tem permissão para gerenciar usuários.');
      }
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, is_aprovador: novoValor } : u)));
      toast({ title: novoValor ? 'Passou a aprovar' : 'Deixou de aprovar por interruptor individual' });
    } catch (error: any) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvandoAprovador(null);
    }
  }

  /**
   * Quem pode aprovar: pelo perfil ('simulacoes.aprovar') ou pela marcação
   * individual de Aprovador. É a mesma regra que o banco usa para escolher quem
   * recebe o e-mail — a opção de aviso só faz sentido para essas pessoas.
   */
  function podeAprovarConta(u: UserRow): boolean {
    return u.is_aprovador || (!!u.perfil_id && !!perfis.get(u.perfil_id)?.permissoes.has('simulacoes.aprovar'));
  }

  /** Liga ou desliga o e-mail de "simulação enviada para aprovação" desta pessoa. */
  async function toggleAviso(userId: string, novoValor: boolean) {
    setSalvandoAviso(userId);
    try {
      // Confere linhas afetadas: UPDATE barrado por RLS casa com zero linhas e
      // não gera erro, o que faria a tela confirmar um salvamento que não houve.
      const { data: atualizados, error } = await supabase
        .from('profiles')
        .update({ recebe_aviso_aprovacao: novoValor })
        .eq('user_id', userId)
        .select('user_id');
      if (error) throw error;
      if (!atualizados || atualizados.length === 0) {
        throw new Error('Nenhum registro foi alterado — verifique se sua conta tem permissão para gerenciar usuários.');
      }
      setUsers((prev) => prev.map((u) => (u.user_id === userId ? { ...u, recebe_aviso_aprovacao: novoValor } : u)));
      toast({ title: novoValor ? 'Passou a receber o aviso por e-mail' : 'Deixou de receber o aviso por e-mail' });
    } catch (error: any) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvandoAviso(null);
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
      toast({
        title: nuncaAcessou.has(userId) ? 'E-mail de primeiro acesso enviado!' : 'E-mail de redefinição enviado!',
        description: 'A pessoa receberá um link para definir a senha e entrar.',
      });
    } catch (error: any) {
      toast({ title: 'Erro ao enviar e-mail', description: getUserFriendlyError(error), variant: 'destructive' });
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
   * O time e atribuido aqui, a mao, e o recorte por time usa esse valor.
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
        throw new Error('Nenhum registro foi alterado — verifique se sua conta tem permissão para gerenciar usuários.');
      }
      setUsers((prev) => prev.map((u) => u.user_id === userId
        ? { ...u, cvcrm_idtime: semTime ? null : valor, cvcrm_time_nome: semTime ? null : (time?.nome ?? null) }
        : u));
      toast({ title: semTime ? 'Time removido' : 'Time vinculado' });
    } catch (error: any) {
      toast({ title: 'Erro ao vincular time', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvandoTime(null);
    }
  }

  const ativos = users.filter(u => !u.is_blocked).length;
  const bloqueados = users.filter(u => u.is_blocked).length;
  const gestores = users.filter(u => concede(u.perfil_id, 'usuarios.gerenciar')).length;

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
          { label: 'Gerenciam usuários', value: gestores, icon: <ShieldAlert className="h-4 w-4" />, color: 'text-purple-600 bg-purple-100' },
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
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {users.length} usuário(s) de sistema. O que cada perfil permite é definido na aba Perfis.
        </p>
        {/* Cadastrar aqui sempre escolhe um perfil — quem só gerencia usuários
            (sem atribuir perfil) cadastra corretores pela aba Corretores. */}
        {podeAtribuirPerfil && (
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
                <Select value={newPerfilId} onValueChange={setNewPerfilId}>
                  <SelectTrigger><SelectValue placeholder="Selecione o perfil" /></SelectTrigger>
                  <SelectContent>
                    {perfisDoSistema.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full gap-2" disabled={isCreating || !newPerfilId}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin" />}
                Cadastrar Usuário
              </Button>
            </form>
          </DialogContent>
        </Dialog>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        O caminho normal para vincular um gerente ao time é Sincronização → "Gerentes no CVCRM" —
        lá o time já vem certo, só falta apontar a conta. O seletor de time abaixo é para correção
        pontual.
      </p>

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
                <TableHead className="font-semibold">Aviso por e-mail</TableHead>
                <TableHead className="font-semibold">Cadastro</TableHead>
                <TableHead className="text-right font-semibold">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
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
                    {podeAtribuirPerfil ? (
                      <Select
                        value={user.perfil_id ?? undefined}
                        onValueChange={(val) => handlePerfilChange(user.user_id, val)}
                        disabled={ehMinhaConta || salvandoPerfil === user.user_id}
                      >
                        <SelectTrigger
                          className="w-48 h-8 text-xs"
                          title={ehMinhaConta ? 'Você não pode alterar o próprio perfil de acesso' : undefined}
                        >
                          <SelectValue placeholder="Sem perfil" />
                        </SelectTrigger>
                        <SelectContent>
                          {perfisDoSistema.map((p) => (
                            <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      // Sem "atribuir perfil": vê o perfil, não troca — é o que
                      // separa gerenciar usuários de atribuir perfil de acesso.
                      <span className="text-xs">
                        {(user.perfil_id && perfis.get(user.perfil_id)?.nome) ?? 'Sem perfil'}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {user.is_blocked ? (
                      <Badge variant="destructive" className="text-xs">Bloqueado</Badge>
                    ) : (
                      <Badge className="text-xs bg-emerald-100 text-emerald-700 border-0">Ativo</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {acompanhaTime(user.perfil_id) ? (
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
                      <span
                        className="text-xs text-muted-foreground"
                        title="O time só vale para perfis que acompanham o time sem ver todas as simulações"
                      >
                        —
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={user.is_aprovador}
                      onCheckedChange={(v) => toggleAprovador(user.user_id, v)}
                      disabled={salvandoAprovador === user.user_id}
                      aria-label="Aprovador"
                      title="Aprova mesmo que o perfil não conceda, sem mudar o perfil da pessoa"
                    />
                  </TableCell>
                  <TableCell>
                    {podeAprovarConta(user) ? (
                      <Switch
                        checked={user.recebe_aviso_aprovacao}
                        onCheckedChange={(v) => toggleAviso(user.user_id, v)}
                        disabled={salvandoAviso === user.user_id}
                        aria-label="Receber e-mail quando uma simulação for enviada para aprovação"
                        title="Recebe um e-mail quando uma simulação é enviada para aprovação"
                      />
                    ) : (
                      <span
                        className="text-xs text-muted-foreground"
                        title="Só quem pode aprovar recebe o aviso. Dê a permissão de aprovar ou marque como Aprovador."
                      >
                        —
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {format(new Date(user.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0"
                        onClick={() => handleResetPassword(user.user_id)}
                        disabled={resettingUserId === user.user_id}
                        title={nuncaAcessou.has(user.user_id) ? 'Enviar 1º acesso' : 'Redefinir senha'}>
                        {resettingUserId === user.user_id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : nuncaAcessou.has(user.user_id)
                            ? <MailPlus className="h-4 w-4 text-primary" />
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
