import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { getUserFriendlyError } from '@/lib/errorHandler';
import { PERMISSOES_SENSIVEIS, permissoesJaIncluidas, type Permissao as PermissaoChave } from '@/lib/permissoes';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Check, Copy, Info, Loader2, Lock, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2, Users,
} from 'lucide-react';

interface Permissao {
  chave: string;
  grupo: string;
  rotulo: string;
  descricao: string;
  ordem: number;
}

interface Perfil {
  id: string;
  nome: string;
  descricao: string | null;
  permissoes_fixas: boolean;
}

type Dialogo = { modo: 'criar' } | { modo: 'editar'; perfil: Perfil };

/** Gravação que o banco aceitou sem erro, mas sem alterar nada (RLS casou zero linhas). */
class NadaAlterado extends Error {}

const ehSensivel = (chave: string) => (PERMISSOES_SENSIVEIS as readonly string[]).includes(chave);

function mensagemDoBanco(erro: unknown): string {
  if (erro instanceof NadaAlterado) return erro.message;
  const e = erro as { code?: string; message?: string };
  if (e?.code === '23505') return 'Já existe um perfil com esse nome.';
  if (e?.code === '23503') return 'Este perfil ainda tem usuários. Mova-os para outro perfil antes de excluir.';
  const msg = e?.message ?? '';
  if (msg.includes('row-level security')) return 'Sua conta não tem permissão para gerenciar perfis.';
  // As travas do banco (perfil do produto, última pessoa que gerencia usuários)
  // já explicam o motivo em português.
  if (e?.code === '42501' && msg) return msg;
  return getUserFriendlyError(erro);
}

/**
 * Matriz de perfis de acesso × permissões.
 *
 * Marcar e desmarcar grava na hora: desde a etapa 2 as policies do banco decidem
 * por has_permission(), então o que está aqui é exatamente o que cada pessoa pode
 * fazer. O perfil Corretor é do produto e fica travado — no banco, não só aqui.
 */
export default function AdminPerfis() {
  const { toast } = useToast();
  const { user, can, recarregarPermissoes } = useAuth();
  const podeEditar = can('perfis.gerenciar');

  const [permissoes, setPermissoes] = useState<Permissao[]>([]);
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [concedidas, setConcedidas] = useState<Set<string>>(new Set());
  const [usuariosPorPerfil, setUsuariosPorPerfil] = useState<Map<string, number>>(new Map());
  const [meuPerfilId, setMeuPerfilId] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [salvandoCelula, setSalvandoCelula] = useState<string | null>(null);
  const [concessaoPendente, setConcessaoPendente] = useState<{ perfil: Perfil; permissao: Permissao } | null>(null);

  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [formNome, setFormNome] = useState('');
  const [formDescricao, setFormDescricao] = useState('');
  const [formCopiarDe, setFormCopiarDe] = useState('nenhum');
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);

  const [excluirAlvo, setExcluirAlvo] = useState<Perfil | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const carregar = useCallback(async () => {
    const [perms, perfs, vinculos, atribuicoes] = await Promise.all([
      supabase.from('permissoes').select('chave, grupo, rotulo, descricao, ordem').order('ordem'),
      supabase.from('perfis_acesso').select('id, nome, descricao, permissoes_fixas'),
      supabase.from('perfil_permissoes').select('perfil_id, permissao'),
      supabase.from('usuario_perfil').select('user_id, perfil_id'),
    ]);

    const falha = perms.error ?? perfs.error ?? vinculos.error ?? atribuicoes.error;
    if (falha) throw falha;

    setPermissoes((perms.data ?? []) as Permissao[]);
    setPerfis((perfs.data ?? []) as Perfil[]);
    setConcedidas(new Set((vinculos.data ?? []).map((v) => `${v.perfil_id}::${v.permissao}`)));

    const contagem = new Map<string, number>();
    for (const a of atribuicoes.data ?? []) {
      contagem.set(a.perfil_id, (contagem.get(a.perfil_id) ?? 0) + 1);
    }
    setUsuariosPorPerfil(contagem);
    setMeuPerfilId((atribuicoes.data ?? []).find((a) => a.user_id === user?.id)?.perfil_id ?? null);
  }, [user?.id]);

  useEffect(() => {
    let cancelado = false;
    carregar()
      .catch((e) => {
        if (!cancelado) setErro('Não foi possível carregar os perfis de acesso.');
        if (import.meta.env.DEV) console.error(e);
      })
      .finally(() => { if (!cancelado) setCarregando(false); });
    return () => { cancelado = true; };
  }, [carregar]);

  async function recarregar() {
    try {
      await carregar();
    } catch {
      toast({ title: 'Alteração salva, mas a tabela não atualizou', description: 'Recarregue a página.', variant: 'destructive' });
    }
  }

  // Do perfil com menos permissões para o com mais: dá a leitura natural de
  // "degraus" (Corretor → Gerente → Administrador) sem depender de nome fixo.
  const perfisOrdenados = useMemo(() => {
    const quantas = (p: Perfil) =>
      permissoes.filter((perm) => concedidas.has(`${p.id}::${perm.chave}`)).length;
    return [...perfis].sort((a, b) => quantas(a) - quantas(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [perfis, permissoes, concedidas]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Permissao[]>();
    for (const p of permissoes) {
      if (!mapa.has(p.grupo)) mapa.set(p.grupo, []);
      mapa.get(p.grupo)!.push(p);
    }
    return [...mapa.entries()];
  }, [permissoes]);

  const rotuloDe = useCallback(
    (chave: string) => permissoes.find((p) => p.chave === chave)?.rotulo ?? chave,
    [permissoes]
  );

  /**
   * Por perfil, quais permissões marcadas já não mudam nada porque outra
   * permissão marcada no MESMO perfil já garante o mesmo resultado — ex.:
   * marcar "Ver todas as simulações" ao lado de "Editar e decidir sobre
   * qualquer simulação" é redundante, a segunda já inclui a primeira. Avisa
   * em vez de impedir: a combinação não é proibida, só não soma nada.
   */
  const redundanciasPorPerfil = useMemo(() => {
    const mapa = new Map<string, Map<PermissaoChave, PermissaoChave>>();
    for (const perfil of perfisOrdenados) {
      const concedidasDoPerfil = new Set(
        permissoes
          .filter((p) => concedidas.has(`${perfil.id}::${p.chave}`))
          .map((p) => p.chave as PermissaoChave)
      );
      mapa.set(perfil.id, permissoesJaIncluidas(concedidasDoPerfil));
    }
    return mapa;
  }, [perfisOrdenados, permissoes, concedidas]);

  const pessoas = (perfil: Perfil) => usuariosPorPerfil.get(perfil.id) ?? 0;
  const descreverPessoas = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;

  async function alternar(perfil: Perfil, permissao: Permissao, marcar: boolean, confirmado = false) {
    // Conceder acesso a dado pessoal de cliente ou ao controle de acesso passa por
    // confirmação. Revogar não — é o lado seguro.
    if (marcar && !confirmado && ehSensivel(permissao.chave)) {
      setConcessaoPendente({ perfil, permissao });
      return;
    }
    if (
      !marcar && perfil.id === meuPerfilId && permissao.chave === 'perfis.gerenciar' &&
      !confirm('Tirar esta permissão do seu próprio perfil remove o seu acesso a esta tela. Continuar?')
    ) return;

    const chave = `${perfil.id}::${permissao.chave}`;
    setSalvandoCelula(chave);
    try {
      if (marcar) {
        const { error } = await supabase
          .from('perfil_permissoes')
          .insert({ perfil_id: perfil.id, permissao: permissao.chave });
        if (error) throw error;
      } else {
        // Confere linhas afetadas: um DELETE barrado pelo RLS casa com zero linhas
        // e não gera erro — a tela diria que removeu sem ter removido.
        const { data, error } = await supabase
          .from('perfil_permissoes')
          .delete()
          .eq('perfil_id', perfil.id)
          .eq('permissao', permissao.chave)
          .select('perfil_id');
        if (error) throw error;
        if (!data || data.length === 0) {
          throw new NadaAlterado('Nenhuma permissão foi removida — verifique se sua conta pode gerenciar perfis.');
        }
      }

      setConcedidas((prev) => {
        const proximo = new Set(prev);
        if (marcar) proximo.add(chave); else proximo.delete(chave);
        return proximo;
      });
      if (perfil.id === meuPerfilId) await recarregarPermissoes();

      toast({
        title: marcar
          ? `"${permissao.rotulo}" concedida a ${perfil.nome}`
          : `"${permissao.rotulo}" removida de ${perfil.nome}`,
        description: `Vale agora para ${descreverPessoas(pessoas(perfil))}.`,
      });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: mensagemDoBanco(e), variant: 'destructive', duration: 6000 });
    } finally {
      setSalvandoCelula(null);
    }
  }

  function abrirCriacao(copiarDe?: Perfil) {
    setFormNome(copiarDe ? `${copiarDe.nome} (cópia)` : '');
    setFormDescricao(copiarDe?.descricao ?? '');
    setFormCopiarDe(copiarDe?.id ?? 'nenhum');
    setDialogo({ modo: 'criar' });
  }

  function abrirEdicao(perfil: Perfil) {
    setFormNome(perfil.nome);
    setFormDescricao(perfil.descricao ?? '');
    setDialogo({ modo: 'editar', perfil });
  }

  async function salvarPerfil(e: React.FormEvent) {
    e.preventDefault();
    if (!dialogo) return;
    const nome = formNome.trim();
    const descricao = formDescricao.trim() || null;
    if (!nome) return;

    setSalvandoPerfil(true);
    try {
      if (dialogo.modo === 'editar') {
        const { data, error } = await supabase
          .from('perfis_acesso')
          .update({ nome, descricao, updated_at: new Date().toISOString() })
          .eq('id', dialogo.perfil.id)
          .select('id');
        if (error) throw error;
        if (!data || data.length === 0) {
          throw new NadaAlterado('Nenhum perfil foi alterado — verifique se sua conta pode gerenciar perfis.');
        }
        toast({ title: 'Perfil atualizado' });
      } else {
        const { data: criado, error } = await supabase
          .from('perfis_acesso')
          .insert({ nome, descricao })
          .select('id')
          .single();
        if (error) throw error;

        const origem = formCopiarDe === 'nenhum' ? null : formCopiarDe;
        const chaves = origem
          ? permissoes.filter((p) => concedidas.has(`${origem}::${p.chave}`)).map((p) => p.chave)
          : [];

        if (chaves.length > 0) {
          const { error: erroCopia } = await supabase
            .from('perfil_permissoes')
            .insert(chaves.map((permissao) => ({ perfil_id: criado.id, permissao })));
          if (erroCopia) {
            // O perfil existe, mas vazio. Dizer isso é melhor do que reportar sucesso.
            toast({
              title: 'Perfil criado sem as permissões copiadas',
              description: mensagemDoBanco(erroCopia),
              variant: 'destructive',
              duration: 6000,
            });
            setDialogo(null);
            await recarregar();
            return;
          }
        }

        toast({
          title: `Perfil ${nome} criado`,
          description: chaves.length > 0
            ? `${chaves.length} permissões copiadas. Atribua o perfil às pessoas na aba Usuários.`
            : 'Marque na tabela o que ele permite e atribua-o às pessoas na aba Usuários.',
        });
      }
      setDialogo(null);
      await recarregar();
    } catch (erroSalvar) {
      toast({ title: 'Não foi possível salvar o perfil', description: mensagemDoBanco(erroSalvar), variant: 'destructive', duration: 6000 });
    } finally {
      setSalvandoPerfil(false);
    }
  }

  async function excluirPerfil() {
    const alvo = excluirAlvo;
    if (!alvo) return;
    setExcluindo(true);
    try {
      const { data, error } = await supabase.from('perfis_acesso').delete().eq('id', alvo.id).select('id');
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new NadaAlterado('Nenhum perfil foi excluído — verifique se sua conta pode gerenciar perfis.');
      }
      toast({ title: `Perfil ${alvo.nome} excluído` });
      setExcluirAlvo(null);
      await recarregar();
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: mensagemDoBanco(e), variant: 'destructive', duration: 6000 });
    } finally {
      setExcluindo(false);
    }
  }

  if (carregando) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (erro) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-destructive">{erro}</CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-1 items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>
              Marque ou desmarque para mudar o que cada perfil permite. <strong>A mudança vale na
              hora</strong> para todas as pessoas do perfil.
            </p>
            <p className="text-blue-800/80">
              Quem estiver com o sistema aberto vê os menus atualizados ao recarregar a página. O
              perfil Corretor é do produto e não pode ser alterado.
            </p>
          </div>
        </div>
        {podeEditar && (
          <Button onClick={() => abrirCriacao()} className="gap-2 flex-shrink-0">
            <Plus className="h-4 w-4" />
            Novo perfil
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Perfis de acesso
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {perfis.length} perfis · {permissoes.length} permissões
          </p>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="text-left font-semibold px-4 py-3 min-w-[280px]">Permissão</th>
                  {perfisOrdenados.map((perfil) => (
                    <th key={perfil.id} className="px-3 py-3 text-center font-semibold min-w-[140px] align-bottom">
                      <div className="flex flex-col items-center gap-1">
                        <div className="flex items-center gap-0.5">
                          <span className="leading-tight" title={perfil.descricao ?? undefined}>{perfil.nome}</span>
                          {podeEditar && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6"
                                  aria-label={`Ações do perfil ${perfil.nome}`}
                                >
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => abrirEdicao(perfil)}>
                                  <Pencil className="mr-2 h-4 w-4" />
                                  {perfil.permissoes_fixas ? 'Editar descrição' : 'Renomear'}
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => abrirCriacao(perfil)}>
                                  <Copy className="mr-2 h-4 w-4" />
                                  Duplicar
                                </DropdownMenuItem>
                                {!perfil.permissoes_fixas && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      disabled={pessoas(perfil) > 0}
                                      onClick={() => setExcluirAlvo(perfil)}
                                      className="text-destructive focus:text-destructive"
                                    >
                                      <Trash2 className="mr-2 h-4 w-4" />
                                      {pessoas(perfil) > 0 ? 'Excluir (tem usuários)' : 'Excluir'}
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                        <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                          <Users className="h-3 w-3" />
                          {pessoas(perfil)}
                        </span>
                        {perfil.permissoes_fixas && (
                          <Badge
                            variant="outline"
                            className="gap-1 text-[10px] font-normal text-muted-foreground"
                            title="Permissões definidas pelo produto. Não podem ser alteradas."
                          >
                            <Lock className="h-2.5 w-2.5" />
                            fixo
                          </Badge>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {grupos.map(([grupo, itens]) => (
                  <Fragment key={grupo}>
                    <tr className="bg-muted/20">
                      <td
                        colSpan={perfisOrdenados.length + 1}
                        className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        {grupo}
                      </td>
                    </tr>
                    {itens.map((perm) => (
                      <tr key={perm.chave} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <div className="font-medium">{perm.rotulo}</div>
                          <div className="text-xs text-muted-foreground mt-0.5 leading-snug">
                            {perm.descricao}
                          </div>
                        </td>
                        {perfisOrdenados.map((perfil) => {
                          const chave = `${perfil.id}::${perm.chave}`;
                          const tem = concedidas.has(chave);
                          const editavel = podeEditar && !perfil.permissoes_fixas;
                          // O banco recusa; travar aqui mostra a regra antes do clique.
                          const travaPropria = perfil.id === meuPerfilId && perm.chave === 'usuarios.gerenciar' && tem;
                          // Marcada, mas outra permissão do mesmo perfil já garante o
                          // mesmo resultado — não é proibido, só não muda nada.
                          const incluidaPor = tem
                            ? redundanciasPorPerfil.get(perfil.id)?.get(perm.chave as PermissaoChave)
                            : undefined;

                          return (
                            <td key={perfil.id} className="px-3 py-3 text-center">
                              {!editavel ? (
                                tem ? (
                                  <span className="inline-flex items-center gap-1" title={incluidaPor
                                    ? `Já incluída por "${rotuloDe(incluidaPor)}" neste perfil`
                                    : undefined}
                                  >
                                    <Check
                                      className={`h-4 w-4 ${incluidaPor ? 'text-emerald-600/40' : 'text-emerald-600'}`}
                                      aria-label={`${perfil.nome} tem ${perm.rotulo}`}
                                    />
                                  </span>
                                ) : (
                                  <span
                                    className="text-muted-foreground/40"
                                    aria-label={`${perfil.nome} não tem ${perm.rotulo}`}
                                  >
                                    —
                                  </span>
                                )
                              ) : salvandoCelula === chave ? (
                                <Loader2 className="h-4 w-4 mx-auto animate-spin text-muted-foreground" />
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    className="inline-flex"
                                    title={travaPropria
                                      ? 'Você não pode remover do seu próprio perfil a permissão de gerenciar usuários'
                                      : undefined}
                                  >
                                    <Checkbox
                                      checked={tem}
                                      disabled={travaPropria || salvandoCelula !== null}
                                      onCheckedChange={(v) => alternar(perfil, perm, v === true)}
                                      aria-label={`${tem ? 'Remover' : 'Conceder'} ${perm.rotulo} ${tem ? 'de' : 'a'} ${perfil.nome}`}
                                    />
                                  </span>
                                  {incluidaPor && (
                                    <span title={`Já incluída por "${rotuloDe(incluidaPor)}" neste perfil — marcada ou não, não muda o acesso.`}>
                                      <Info className="h-3 w-3 text-muted-foreground/60" aria-hidden="true" />
                                    </span>
                                  )}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Info className="h-3 w-3 flex-shrink-0" />
        Uma marca esmaecida com <Info className="h-3 w-3 inline" /> ao lado significa que outra
        permissão do mesmo perfil já garante o mesmo acesso — desmarcá-la não tira nada.
      </p>
      <p className="text-xs text-muted-foreground">
        Ver e criar as próprias simulações não aparece na lista porque vale para qualquer usuário:
        é o ponto de partida de todo perfil, não uma permissão a conceder.
      </p>

      {/* Confirmação de permissão sensível */}
      <AlertDialog open={!!concessaoPendente} onOpenChange={(aberto) => { if (!aberto) setConcessaoPendente(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Conceder "{concessaoPendente?.permissao.rotulo}"?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>{concessaoPendente?.permissao.descricao}</p>
                <p>
                  Vale imediatamente para {descreverPessoas(concessaoPendente ? pessoas(concessaoPendente.perfil) : 0)} com
                  o perfil <strong>{concessaoPendente?.perfil.nome}</strong>.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const pendente = concessaoPendente;
                setConcessaoPendente(null);
                if (pendente) alternar(pendente.perfil, pendente.permissao, true, true);
              }}
            >
              Conceder
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Criar / editar perfil */}
      <Dialog open={!!dialogo} onOpenChange={(aberto) => { if (!aberto && !salvandoPerfil) setDialogo(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialogo?.modo === 'editar' ? `Editar perfil ${dialogo.perfil.nome}` : 'Novo perfil de acesso'}
            </DialogTitle>
            <DialogDescription>
              {dialogo?.modo === 'editar'
                ? 'As permissões são alteradas direto na tabela.'
                : 'Depois de criar, marque na tabela o que o perfil permite e atribua-o às pessoas na aba Usuários.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={salvarPerfil} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="perfil-nome">Nome *</Label>
              <Input
                id="perfil-nome"
                value={formNome}
                onChange={(e) => setFormNome(e.target.value)}
                required
                maxLength={60}
                placeholder="Ex.: Coordenador comercial"
                disabled={dialogo?.modo === 'editar' && dialogo.perfil.permissoes_fixas}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="perfil-descricao">Descrição</Label>
              <Textarea
                id="perfil-descricao"
                value={formDescricao}
                onChange={(e) => setFormDescricao(e.target.value)}
                rows={2}
                maxLength={200}
                placeholder="Para quem é este perfil"
              />
            </div>
            {dialogo?.modo === 'criar' && (
              <div className="space-y-2">
                <Label>Começar com as permissões de</Label>
                <Select value={formCopiarDe} onValueChange={setFormCopiarDe}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nenhum">Nenhum — começar vazio</SelectItem>
                    {perfisOrdenados.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogo(null)} disabled={salvandoPerfil}>
                Cancelar
              </Button>
              <Button type="submit" disabled={salvandoPerfil || !formNome.trim()}>
                {salvandoPerfil && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {dialogo?.modo === 'editar' ? 'Salvar' : 'Criar perfil'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Excluir perfil */}
      <AlertDialog open={!!excluirAlvo} onOpenChange={(aberto) => { if (!aberto && !excluindo) setExcluirAlvo(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir o perfil {excluirAlvo?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              O perfil não tem ninguém atribuído. As permissões marcadas nele são descartadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={excluindo}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => { e.preventDefault(); excluirPerfil(); }}
            >
              {excluindo && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
