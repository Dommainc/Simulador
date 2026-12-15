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
import { useAuth } from '@/contexts/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { comissoesDisponivel } from '@/lib/comissoes/banco';
import { useAcessoComissoes } from '@/lib/comissoes/acesso';
import { podeGerirComissoes } from '@/lib/comissoes/permissoes';
import { listarBeneficiarios } from '@/lib/comissoes/beneficiarios/repositorio';
import { listarGerentesDoPainel, statusPagamento } from '@/lib/comissoes/beneficiarios/painel';
import {
  Loader2, UserPlus, Trash2, KeyRound, ShieldBan, ShieldCheck,
  Users, UserCheck, UserX, Link2, Pencil, MailPlus,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface CorretorRow {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  created_at: string;
  is_blocked: boolean;
  simulacoes_count: number;
  /** Id do corretor no CVCRM. Sem ele, o corretor não consegue consultar pré-cadastros. */
  cvcrm_corretor_id: string | null;
  /** Nome do time no CVCRM, espelhado pela sincronizacao. */
  cvcrm_time_nome: string | null;
}

export default function AdminCorretores() {
  const { toast } = useToast();
  const { can } = useAuth();
  const acessoComissoes = useAcessoComissoes();
  const mostrarPagamento = comissoesDisponivel && podeGerirComissoes(acessoComissoes);
  // Dados de pagamento (Pix e código do Sienge) vêm do cadastro de beneficiários, casados pelo id do CV.
  const { data: beneficiarios } = useQuery({ queryKey: ['comissoes', 'beneficiarios'], queryFn: listarBeneficiarios, enabled: mostrarPagamento });
  const beneficiarioPorCv = new Map((beneficiarios ?? []).filter((b) => b.tipo === 'corretor' && b.id_cv).map((b) => [b.id_cv as string, b]));
  const beneficiarioGerentePorCv = new Map((beneficiarios ?? []).filter((b) => b.tipo === 'usuario' && b.id_cv).map((b) => [b.id_cv as string, b]));
  const { data: gerentes } = useQuery({ queryKey: ['comissoes', 'gerentes-painel'], queryFn: listarGerentesDoPainel, enabled: mostrarPagamento });

  const [corretores, setCorretores] = useState<CorretorRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('todos');
  const [filtroVinculo, setFiltroVinculo] = useState('todos');
  const [filtroTime, setFiltroTime] = useState('todos');

  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  // Quem nunca fez login (nenhuma senha própria ainda — só a aleatória que
  // ninguém conhece) recebe "Enviar 1º acesso" em vez de "Redefinir senha":
  // pedir para "resetar" uma senha que a pessoa nunca teve é confuso.
  const [nuncaAcessou, setNuncaAcessou] = useState<Set<string>>(new Set());
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  // Edição do id do CVCRM por linha: guarda o valor digitado até ser salvo.
  const [rascunhoCvcrm, setRascunhoCvcrm] = useState<Record<string, string>>({});
  const [salvandoCvcrm, setSalvandoCvcrm] = useState<string | null>(null);
  const [inspecionando, setInspecionando] = useState(false);

  const [editTarget, setEditTarget] = useState<CorretorRow | null>(null);
  const [editNome, setEditNome] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editTelefone, setEditTelefone] = useState('');
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);


  const [createOpen, setCreateOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Corretor é quem está no perfil de permissões fixas — o do produto, que a
      // conta recebe ao nascer. Identificado pela trava, não pelo nome.
      const { data: perfisFixos, error: erroPerfis } = await supabase
        .from('perfis_acesso')
        .select('id')
        .eq('permissoes_fixas', true);
      if (erroPerfis) throw erroPerfis;

      const idsFixos = (perfisFixos ?? []).map((p) => p.id);
      const { data: vinculos, error: erroVinculos } = idsFixos.length > 0
        ? await supabase.from('usuario_perfil').select('user_id').in('perfil_id', idsFixos)
        : { data: [], error: null };
      if (erroVinculos) throw erroVinculos;

      if (!vinculos || vinculos.length === 0) {
        setCorretores([]);
        setIsLoading(false);
        return;
      }

      const corretorIds = vinculos.map(r => r.user_id);

      const { data: profilesData } = await supabase
        .from('profiles')
        .select('user_id, full_name, email, phone, created_at, is_blocked, cvcrm_corretor_id, cvcrm_time_nome')
        .in('user_id', corretorIds)
        .order('full_name');

      const { data: simsData } = await supabase
        .from('simulacoes')
        .select('user_id')
        .in('user_id', corretorIds);

      const rows: CorretorRow[] = ((profilesData ?? []) as any[]).map((p: any) => {
        const simCount = (simsData || []).filter(s => s.user_id === p.user_id).length;
        return {
          user_id: p.user_id,
          full_name: p.full_name,
          email: p.email,
          phone: p.phone ?? null,
          created_at: p.created_at,
          is_blocked: p.is_blocked ?? false,
          simulacoes_count: simCount,
          cvcrm_corretor_id: (p as any).cvcrm_corretor_id ?? null,
          cvcrm_time_nome: (p as any).cvcrm_time_nome ?? null,
        };
      });

      setCorretores(rows);
      setRascunhoCvcrm({});
    } catch (error) {
      if (import.meta.env.DEV) console.error(error);
      toast({ title: 'Erro ao carregar corretores', variant: 'destructive' });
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

  useEffect(() => { fetchData(); fetchAcessos(); }, [fetchData, fetchAcessos]);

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
          // Sem perfil_id: a conta nasce no perfil Corretor (handle_new_user).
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

  /**
   * Vincula o corretor ao cadastro dele no CVCRM. Esse id é o que autoriza a
   * consulta de pré-cadastros: sem ele preenchido, o corretor não consegue
   * buscar nenhum (a regra roda na edge function cv-crm-lookup).
   */
  async function handleSalvarCvcrmId(userId: string) {
    const valor = (rascunhoCvcrm[userId] ?? '').trim();
    setSalvandoCvcrm(userId);
    try {
      // O .select() no fim não é decoração: um UPDATE barrado pelo RLS casa com
      // zero linhas e o Postgres não trata isso como erro, então sem conferir o
      // retorno a tela diria "salvo" sem ter salvo nada — foi exatamente o que
      // acontecia enquanto profiles não tinha policy de UPDATE para admin.
      const { data: atualizados, error } = await (supabase as any)
        .from('profiles')
        .update({ cvcrm_corretor_id: valor === '' ? null : valor })
        .eq('user_id', userId)
        .select('user_id');
      if (error) throw error;
      if (!atualizados || atualizados.length === 0) {
        throw new Error('Nenhum registro foi alterado — verifique se sua conta tem permissão de administrador.');
      }

      setCorretores((prev) =>
        prev.map((c) => (c.user_id === userId ? { ...c, cvcrm_corretor_id: valor === '' ? null : valor } : c))
      );
      setRascunhoCvcrm((prev) => {
        const copia = { ...prev };
        delete copia[userId];
        return copia;
      });
      toast({ title: valor ? 'Corretor vinculado ao CVCRM' : 'Vínculo com o CVCRM removido' });
    } catch (error: any) {
      // O índice único impede que dois usuários reivindiquem o mesmo cadastro.
      const duplicado = String(error?.message ?? '').includes('profiles_cvcrm_corretor_id_key');
      toast({
        title: 'Erro ao vincular',
        description: duplicado
          ? 'Este id do CVCRM já está vinculado a outro usuário.'
          : getUserFriendlyError(error),
        variant: 'destructive',
      });
    } finally {
      setSalvandoCvcrm(null);
    }
  }

  /**
   * Espelha o cadastro de corretores do CVCRM nos perfis do simulador, casando
   * por e-mail. Preenche o id do corretor (que autoriza o acesso ao pré-cadastro)
   * e o time (que dá ao gerente visibilidade sobre a equipe).
   */
  async function handleSincronizarCvcrm() {
    setInspecionando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('cv-crm-sync', {
        body: { action: 'sincronizar' },
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
      if (error) {
        let detalhe = error.message;
        try {
          const corpo = await (error as any)?.context?.json?.();
          if (corpo?.error) detalhe = corpo.error;
        } catch { /* sem corpo legível */ }
        throw new Error(detalhe);
      }
      // O corpo completo fica só no console, pra quem for investigar — a
      // tela mostra um resumo direto, não mais um dump de JSON.
      if (import.meta.env.DEV) console.log('[sincronizar-cvcrm]', data);
      await fetchData();

      const criados = (data as any)?.criados?.length ?? 0;
      const vinculados = (data as any)?.vinculados?.length ?? 0;
      const atualizados = (data as any)?.atualizados?.length ?? 0;
      const falhas = ((data as any)?.falhas ?? []) as { nome?: string }[];

      const partes: string[] = [];
      if (criados > 0) partes.push(`${criados} conta(s) criada(s)`);
      if (vinculados > 0) partes.push(`${vinculados} vínculo(s) atualizado(s)`);
      if (atualizados > 0) partes.push(`${atualizados} e-mail(s) corrigido(s)`);

      let descricao = partes.length > 0 ? partes.join(', ') : 'Nada novo desde a última vez.';
      if (falhas.length > 0) {
        const nomes = falhas.slice(0, 2).map((f) => f.nome).filter(Boolean).join(', ');
        descricao += ` · ${falhas.length} pendência(s) precisam de você: ${nomes}${falhas.length > 2 ? '…' : ''}`;
      }

      toast({
        title: 'Sincronização concluída',
        description: descricao,
        variant: falhas.length > 0 ? 'destructive' : undefined,
        duration: falhas.length > 0 ? 8000 : undefined,
      });
    } catch (error: any) {
      toast({
        title: 'Não foi possível consultar o CVCRM',
        description: error?.message ?? 'Erro desconhecido',
        variant: 'destructive',
        duration: 6000,
      });
    } finally {
      setInspecionando(false);
    }
  }

  function abrirEdicao(corretor: CorretorRow) {
    setEditTarget(corretor);
    setEditNome(corretor.full_name);
    setEditEmail(corretor.email);
    setEditTelefone(corretor.phone ?? '');
  }

  /**
   * Passa pela edge function (não por UPDATE direto) porque o e-mail precisa
   * mudar em dois lugares: `auth.users.email`, que é o que o corretor usa para
   * entrar, e `profiles.email`, que é só o espelho mostrado na tela. Gravar só
   * o segundo deixaria a tela certa e o login errado.
   */
  async function handleSalvarEdicao(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const emailMudou = editEmail.trim() !== editTarget.email;

    if (emailMudou && editTarget.cvcrm_corretor_id && !confirm(
      'Este corretor já está vinculado ao CVCRM pelo e-mail atual. Mudar o e-mail aqui não muda no CVCRM — ' +
      'a próxima sincronização pode não reconhecer mais esta conta pelo e-mail antigo. Continuar mesmo assim?'
    )) return;

    setSalvandoEdicao(true);
    try {
      const response = await supabase.functions.invoke('admin-users', {
        body: {
          action: 'update-profile',
          user_id: editTarget.user_id,
          full_name: editNome.trim(),
          phone: editTelefone.trim() || null,
          ...(emailMudou ? { email: editEmail.trim() } : {}),
        },
      });
      if (response.error) throw response.error;
      if (response.data?.error) throw new Error(response.data.error);

      setCorretores((prev) => prev.map((c) => c.user_id === editTarget.user_id
        ? { ...c, full_name: editNome.trim(), email: emailMudou ? editEmail.trim() : c.email, phone: editTelefone.trim() || null }
        : c));
      toast({ title: 'Cadastro atualizado!' });
      setEditTarget(null);
    } catch (error: any) {
      toast({ title: 'Erro ao salvar', description: getUserFriendlyError(error), variant: 'destructive', duration: 6000 });
    } finally {
      setSalvandoEdicao(false);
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
      toast({
        title: nuncaAcessou.has(userId) ? 'E-mail de primeiro acesso enviado!' : 'E-mail de redefinição enviado!',
      });
    } catch (error: any) {
      toast({ title: 'Erro ao enviar e-mail', description: getUserFriendlyError(error), variant: 'destructive' });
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
  const vinculados = corretores.filter(c => !!c.cvcrm_corretor_id).length;
  const semVinculo = corretores.length - vinculados;

  // Times vindos do CVCRM, que passou a ser a fonte da verdade. Derivados dos
  // proprios corretores para o seletor refletir exatamente o que existe na base.
  const timesDisponiveis = [...new Set(
    corretores.map(c => c.cvcrm_time_nome).filter((t): t is string => !!t)
  )].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const termo = busca.trim().toLowerCase();
  const filtrados = corretores.filter(c => {
    const casaBusca = !termo ||
      c.full_name.toLowerCase().includes(termo) ||
      c.email.toLowerCase().includes(termo) ||
      (c.cvcrm_time_nome || '').toLowerCase().includes(termo) ||
      (c.cvcrm_corretor_id || '').includes(termo);

    const casaStatus =
      filtroStatus === 'todos' ||
      (filtroStatus === 'ativos' && !c.is_blocked) ||
      (filtroStatus === 'bloqueados' && c.is_blocked);

    const casaVinculo =
      filtroVinculo === 'todos' ||
      (filtroVinculo === 'vinculados' && !!c.cvcrm_corretor_id) ||
      (filtroVinculo === 'sem-vinculo' && !c.cvcrm_corretor_id);

    const casaTime =
      filtroTime === 'todos' ||
      (filtroTime === 'sem-time' && !c.cvcrm_time_nome) ||
      c.cvcrm_time_nome === filtroTime;

    return casaBusca && casaStatus && casaVinculo && casaTime;
  });

  const temFiltroAtivo =
    !!termo || filtroStatus !== 'todos' || filtroVinculo !== 'todos' || filtroTime !== 'todos';

  const limparFiltros = () => {
    setBusca('');
    setFiltroStatus('todos');
    setFiltroVinculo('todos');
    setFiltroTime('todos');
  };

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
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        {[
          { label: 'Total', value: corretores.length, icon: <Users className="h-4 w-4" />, color: 'text-primary bg-primary/10' },
          { label: 'Ativos', value: ativos, icon: <UserCheck className="h-4 w-4" />, color: 'text-emerald-600 bg-emerald-100' },
          { label: 'Bloqueados', value: bloqueados, icon: <UserX className="h-4 w-4" />, color: 'text-red-500 bg-red-100' },
          { label: 'Vinculados ao CVCRM', value: vinculados, icon: <Link2 className="h-4 w-4" />, color: 'text-blue-600 bg-blue-100' },
          { label: 'Sem vínculo', value: semVinculo, icon: <Link2 className="h-4 w-4" />, color: 'text-amber-500 bg-amber-100' },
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
          placeholder="Buscar por nome, e-mail, time ou ID do CVCRM…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="max-w-sm"
        />
        <div className="flex items-center gap-2">
          {can('sincronizacao.executar') && (
            <Button variant="outline" className="gap-2" disabled={inspecionando} onClick={handleSincronizarCvcrm}>
              {inspecionando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              Sincronizar com CVCRM
            </Button>
          )}
          <Button onClick={() => setCreateOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" />
            Novo Corretor
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Select value={filtroStatus} onValueChange={setFiltroStatus}>
          <SelectTrigger className="h-9 w-40 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            <SelectItem value="ativos">Somente ativos</SelectItem>
            <SelectItem value="bloqueados">Somente bloqueados</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filtroVinculo} onValueChange={setFiltroVinculo}>
          <SelectTrigger className="h-9 w-48 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Vínculo: todos</SelectItem>
            <SelectItem value="vinculados">Vinculados ao CVCRM</SelectItem>
            <SelectItem value="sem-vinculo">Sem vínculo</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filtroTime} onValueChange={setFiltroTime}>
          <SelectTrigger className="h-9 w-64 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os times</SelectItem>
            <SelectItem value="sem-time">Sem time</SelectItem>
            {timesDisponiveis.map((t) => (
              <SelectItem key={t} value={t}>{t}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {temFiltroAtivo && (
          <Button variant="ghost" size="sm" className="h-9 text-xs" onClick={limparFiltros}>
            Limpar filtros
          </Button>
        )}

        <span className="ml-auto text-sm text-muted-foreground">
          {temFiltroAtivo
            ? `${filtrados.length} de ${corretores.length} corretores`
            : `${corretores.length} corretor(es) cadastrado(s)`}
        </span>
      </div>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="font-semibold">Nome</TableHead>
                <TableHead className="font-semibold">E-mail</TableHead>
                <TableHead className="font-semibold">Time (CVCRM)</TableHead>
                <TableHead className="font-semibold">ID no CVCRM</TableHead>
                <TableHead className="font-semibold">Simulações</TableHead>
                {mostrarPagamento && <TableHead className="font-semibold">Pagamento (comissão)</TableHead>}
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Cadastro</TableHead>
                <TableHead className="text-right font-semibold">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtrados.length === 0 && (
                <TableRow>
                  <TableCell colSpan={mostrarPagamento ? 9 : 8} className="text-center py-8 text-muted-foreground">
                    {temFiltroAtivo ? (
                      <div className="flex flex-col items-center gap-2">
                        <span>Nenhum corretor corresponde aos filtros.</span>
                        <Button variant="outline" size="sm" onClick={limparFiltros}>
                          Limpar filtros
                        </Button>
                      </div>
                    ) : (
                      'Nenhum corretor cadastrado ainda.'
                    )}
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
                    {/* O time vem do CVCRM, não das tabelas locais: é lá que a
                        estrutura comercial é mantida. Os três estados abaixo
                        distinguem "sem time" de "ainda não sincronizado" — antes
                        os dois apareciam como um genérico "Sem vínculo". */}
                    {corretor.cvcrm_time_nome ? (
                      <span className="text-sm">{corretor.cvcrm_time_nome}</span>
                    ) : corretor.cvcrm_corretor_id ? (
                      <Badge variant="outline" className="text-xs text-muted-foreground">
                        Sem time no CVCRM
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs text-amber-600 border-amber-500/50">
                        Não sincronizado
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const emEdicao = rascunhoCvcrm[corretor.user_id] !== undefined;
                      const valor = emEdicao
                        ? rascunhoCvcrm[corretor.user_id]
                        : (corretor.cvcrm_corretor_id ?? '');
                      const alterado = emEdicao && valor.trim() !== (corretor.cvcrm_corretor_id ?? '');
                      return (
                        <div className="flex items-center gap-1.5">
                          <Input
                            value={valor}
                            onChange={(e) =>
                              setRascunhoCvcrm((prev) => ({ ...prev, [corretor.user_id]: e.target.value }))
                            }
                            placeholder="não vinculado"
                            className={`h-8 w-32 text-xs ${
                              !corretor.cvcrm_corretor_id && !alterado
                                ? 'border-amber-400/60 placeholder:text-amber-600/70'
                                : ''
                            }`}
                          />
                          {alterado && (
                            <Button
                              size="sm"
                              className="h-8 px-2 text-xs"
                              disabled={salvandoCvcrm === corretor.user_id}
                              onClick={() => handleSalvarCvcrmId(corretor.user_id)}
                            >
                              {salvandoCvcrm === corretor.user_id
                                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                : 'Salvar'}
                            </Button>
                          )}
                        </div>
                      );
                    })()}
                  </TableCell>
                  <TableCell>
                    {corretor.simulacoes_count}
                  </TableCell>
                  {mostrarPagamento && (
                    <TableCell>
                      {(() => {
                        if (!corretor.cvcrm_corretor_id) return <Badge variant="outline" className="text-xs text-muted-foreground">Sem vínculo CV</Badge>;
                        if (!beneficiarios) return <span className="text-xs text-muted-foreground">…</span>;
                        const st = statusPagamento(beneficiarioPorCv.get(corretor.cvcrm_corretor_id));
                        return st.pronto
                          ? <Badge className="text-xs bg-emerald-100 text-emerald-700 border-0 hover:bg-emerald-100">Pronto para pagar</Badge>
                          : <Badge variant="outline" className="text-xs text-amber-600 border-amber-500/50" title={`Falta: ${st.faltando.join(', ')}`}>Falta {st.faltando.join(' e ')}</Badge>;
                      })()}
                    </TableCell>
                  )}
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
                        onClick={() => abrirEdicao(corretor)}
                        title="Editar cadastro"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleResetPassword(corretor.user_id)}
                        disabled={resettingUserId === corretor.user_id}
                        title={nuncaAcessou.has(corretor.user_id) ? 'Enviar 1º acesso' : 'Redefinir senha'}
                      >
                        {resettingUserId === corretor.user_id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : nuncaAcessou.has(corretor.user_id)
                            ? <MailPlus className="h-4 w-4 text-primary" />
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

      {/* Gerentes: a comissão de gerência é paga ao beneficiário de tipo "usuario", então o status sai dele, não do corretor */}
      {mostrarPagamento && gerentes && gerentes.length > 0 && (
        <Card className="mt-6">
          <CardContent className="p-0">
            <div className="border-b px-4 py-3">
              <p className="font-semibold">Gerentes</p>
              <p className="text-xs text-muted-foreground">
                Gerentes da Gestão de Times do CV. Quem é corretor e gerente aparece nas duas listas, cada uma com o próprio cadastro de pagamento.
              </p>
            </div>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="font-semibold">Gerente</TableHead>
                  <TableHead className="font-semibold">Time(s)</TableHead>
                  <TableHead className="font-semibold">Pagamento (comissão)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {gerentes.map((g) => (
                  <TableRow key={g.id_cv} className="hover:bg-muted/30">
                    <TableCell className="font-medium">{g.nome}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{g.rotulo.replace(/^Gerente( · )?/, '') || '—'}</TableCell>
                    <TableCell>
                      {!beneficiarios ? (
                        <span className="text-xs text-muted-foreground">…</span>
                      ) : !beneficiarioGerentePorCv.get(g.id_cv) ? (
                        <Badge variant="outline" className="text-xs text-amber-600 border-amber-500/50">Não cadastrado em Beneficiários</Badge>
                      ) : (() => {
                        const st = statusPagamento(beneficiarioGerentePorCv.get(g.id_cv));
                        return st.pronto
                          ? <Badge className="text-xs bg-emerald-100 text-emerald-700 border-0 hover:bg-emerald-100">Pronto para pagar</Badge>
                          : <Badge variant="outline" className="text-xs text-amber-600 border-amber-500/50" title={`Falta: ${st.faltando.join(', ')}`}>Falta {st.faltando.join(' e ')}</Badge>;
                      })()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Editar cadastro */}
      <Dialog open={!!editTarget} onOpenChange={(open) => { if (!open && !salvandoEdicao) setEditTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar cadastro</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSalvarEdicao} className="space-y-4">
            <div className="space-y-2">
              <Label>Nome Completo *</Label>
              <Input value={editNome} onChange={(e) => setEditNome(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label>E-mail *</Label>
              <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} required />
              {editTarget?.cvcrm_corretor_id && editEmail.trim() !== editTarget.email && (
                <p className="text-xs text-amber-600">
                  Mudar o e-mail não atualiza o cadastro no CVCRM — a próxima sincronização pode não
                  reconhecer mais esta conta pelo e-mail antigo.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Telefone</Label>
              <Input value={editTelefone} onChange={(e) => setEditTelefone(e.target.value)} placeholder="Não informado" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditTarget(null)} disabled={salvandoEdicao}>
                Cancelar
              </Button>
              <Button type="submit" disabled={salvandoEdicao || !editNome.trim() || !editEmail.trim()}>
                {salvandoEdicao && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Salvar
              </Button>
            </DialogFooter>
          </form>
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
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} placeholder="Mínimo 8 caracteres" />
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
