import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AndamentoCvConfig } from '@/components/admin/AndamentoCvConfig';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { getUserFriendlyError } from '@/lib/errorHandler';
import {
  Loader2, RefreshCw, ShieldBan, Check, AlertTriangle, Clock, UserCog, Building2,
  Link2, Search,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface Execucao {
  id: string;
  iniciada_em: string;
  origem: string;
  sucesso: boolean | null;
  busca_completa: boolean | null;
  corretores_no_cvcrm: number | null;
  contas_criadas: number | null;
  vinculos_atualizados: number | null;
  bloqueios_sugeridos: number | null;
  falhas: number | null;
}

interface Sugestao {
  id: string;
  user_id: string;
  motivo: string;
  detectado_em: string;
  nome?: string;
  email?: string;
}

interface EmpreendimentoPendente {
  nome: string;
  id_empreendimento: string;
}

interface GerenteDetectado {
  id: string;
  idusuario: string;
  nome: string;
  idtime: string;
  time_nome: string | null;
  email: string | null;
  situacao: string;
  user_id: string | null;
}

interface ContaCandidata {
  user_id: string;
  full_name: string;
  email: string;
}

/**
 * Extrai a mensagem que a edge function devolveu no corpo.
 *
 * Em respostas não-2xx o supabase-js entrega um FunctionsHttpError e descarta
 * o corpo — `data` vem nulo. Sem isto, uma recusa explicada ("sua conta não
 * tem permissão para vincular gerentes") chegaria como "Erro desconhecido".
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

// Quanto tempo sem sincronizar já é motivo de desconfiança. A agenda é
// diária (12h); 26h dá folga para o job atrasar um pouco sem disparar um
// alarme falso toda manhã, e ainda assim avisa bem antes de faltar um dia
// inteiro sem rodar.
const HORAS_ATE_SUSPEITAR = 26;

export default function AdminSincronizacao() {
  const { toast } = useToast();
  const { user, can } = useAuth();
  // Uma permissão só para a aba inteira: quem chega até aqui (já exigido para
  // abrir a aba) também decide sobre o que a sincronização encontra.
  const podeAgir = can('sincronizacao.executar');
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [mostrarGerentesResolvidos, setMostrarGerentesResolvidos] = useState(false);

  const [execucoes, setExecucoes] = useState<Execucao[]>([]);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [gerentes, setGerentes] = useState<GerenteDetectado[]>([]);
  const [nomesPorUserId, setNomesPorUserId] = useState<Map<string, string>>(new Map());
  const [contasCandidatas, setContasCandidatas] = useState<ContaCandidata[]>([]);
  const [empreendimentosPendentes, setEmpreendimentosPendentes] = useState<EmpreendimentoPendente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [confirmandoBloqueio, setConfirmandoBloqueio] = useState(false);
  const [aplicando, setAplicando] = useState(false);

  const [vincularAlvo, setVincularAlvo] = useState<GerenteDetectado | null>(null);
  const [buscaConta, setBuscaConta] = useState('');
  const [vinculando, setVinculando] = useState(false);
  const [alternandoSituacao, setAlternandoSituacao] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [exec, fila, ger, espelho, calculo] = await Promise.all([
        supabase.from('cvcrm_sync_execucoes').select('*').order('iniciada_em', { ascending: false }).limit(10),
        supabase.from('cvcrm_bloqueios_sugeridos').select('*').eq('situacao', 'pendente').order('detectado_em'),
        supabase.from('cvcrm_gerentes_detectados').select('*').order('time_nome'),
        supabase.from('empreendimentos_mapa').select('nome, id_empreendimento').order('nome'),
        supabase.from('empreendimentos').select('name'),
      ]);

      setExecucoes((exec.data ?? []) as Execucao[]);
      const gerentesDetectados = (ger.data ?? []) as GerenteDetectado[];
      setGerentes(gerentesDetectados);

      // Candidatas ao vínculo: contas fora do perfil Corretor (o mesmo critério
      // já usado em Usuários e Corretores — identificado pela trava do perfil,
      // não pelo nome). Só busca quem pode decidir o vínculo: ninguém mais usa
      // essa lista.
      if (podeAgir) {
        const { data: perfisFixos } = await supabase
          .from('perfis_acesso').select('id').eq('permissoes_fixas', true);
        const idsFixos = (perfisFixos ?? []).map((p) => p.id);
        const { data: vinculosNaoFixos } = idsFixos.length > 0
          ? await supabase.from('usuario_perfil').select('user_id').not('perfil_id', 'in', `(${idsFixos.join(',')})`)
          : await supabase.from('usuario_perfil').select('user_id');
        const idsCandidatos = new Set((vinculosNaoFixos ?? []).map((v) => v.user_id));
        const idsLigados = gerentesDetectados.map((g) => g.user_id).filter((id): id is string => !!id);
        const idsTodos = [...new Set([...idsCandidatos, ...idsLigados])];

        if (idsTodos.length > 0) {
          const { data: perfis } = await supabase
            .from('profiles').select('user_id, full_name, email').in('user_id', idsTodos);
          setNomesPorUserId(new Map((perfis ?? []).map((p) => [p.user_id, p.full_name])));
          setContasCandidatas(
            (perfis ?? [])
              .filter((p) => idsCandidatos.has(p.user_id))
              .map((p) => ({ user_id: p.user_id, full_name: p.full_name, email: p.email }))
              .sort((a, b) => a.full_name.localeCompare(b.full_name, 'pt-BR'))
          );
        } else {
          setNomesPorUserId(new Map());
          setContasCandidatas([]);
        }
      }

      // Empreendimento espelhado do CVCRM que não tem cadastro em
      // `empreendimentos` não pode ser simulado: é lá que ficam a data de início
      // e a curva de obra, que o CVCRM não fornece. O elo entre as duas tabelas
      // é o nome, porque os ids pertencem a espaços diferentes.
      const nomesComCalculo = new Set(
        (calculo.data ?? []).map((e) => String(e.name ?? '').trim().toLowerCase())
      );
      setEmpreendimentosPendentes(
        (espelho.data ?? [])
          .filter((e) => !nomesComCalculo.has(String(e.nome ?? '').trim().toLowerCase()))
          .map((e) => ({ nome: String(e.nome), id_empreendimento: String(e.id_empreendimento) }))
      );

      // A fila guarda só o user_id; nome e e-mail vêm dos perfis, numa consulta
      // separada porque não há FK entre as duas tabelas para o PostgREST juntar.
      const pendentes = (fila.data ?? []) as Sugestao[];
      if (pendentes.length > 0) {
        const { data: perfis } = await supabase
          .from('profiles')
          .select('user_id, full_name, email')
          .in('user_id', pendentes.map((s) => s.user_id));
        const porId = new Map((perfis ?? []).map((p) => [p.user_id, p]));
        setSugestoes(pendentes.map((s) => ({
          ...s,
          nome: porId.get(s.user_id)?.full_name ?? '(perfil removido)',
          email: porId.get(s.user_id)?.email ?? '',
        })));
      } else {
        setSugestoes([]);
      }
    } catch (error) {
      if (import.meta.env.DEV) console.error(error);
    } finally {
      setCarregando(false);
    }
  }, [podeAgir]);

  useEffect(() => { carregar(); }, [carregar]);

  const ultima = execucoes[0];

  const horasDesdeUltima = useMemo(() => {
    if (!ultima) return null;
    return (Date.now() - new Date(ultima.iniciada_em).getTime()) / 3_600_000;
  }, [ultima]);

  const agendaParada = horasDesdeUltima !== null && horasDesdeUltima > HORAS_ATE_SUSPEITAR;

  async function sincronizarAgora() {
    setSincronizando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { error } = await supabase.functions.invoke('cv-crm-sync', {
        body: { action: 'sincronizar' },
        headers: session?.access_token ? { Authorization: 'Bearer ' + session.access_token } : {},
      });
      if (error) throw error;
      toast({ title: 'Sincronização concluída' });
      await carregar();
    } catch (error) {
      toast({ title: 'Erro ao sincronizar', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSincronizando(false);
    }
  }

  /** Bloqueia de fato as contas escolhidas e fecha as sugestões correspondentes. */
  async function aplicarBloqueios() {
    const alvos = sugestoes.filter((s) => selecionados.has(s.id));
    if (alvos.length === 0) return;

    setAplicando(true);
    let ok = 0;
    const erros: string[] = [];

    for (const alvo of alvos) {
      try {
        // Passa pela edge function: bloquear exige service role (banir no Auth,
        // não só marcar a coluna) e as travas de último-admin moram lá.
        const resposta = await supabase.functions.invoke('admin-users', {
          body: { action: 'toggle-block', user_id: alvo.user_id, is_blocked: true },
        });
        if (resposta.error) throw resposta.error;
        if (resposta.data?.error) throw new Error(resposta.data.error);

        await supabase
          .from('cvcrm_bloqueios_sugeridos')
          .update({ situacao: 'aplicado', decidido_por: user?.id ?? null, decidido_em: new Date().toISOString() })
          .eq('id', alvo.id);
        ok++;
      } catch (e) {
        erros.push(alvo.nome ?? alvo.user_id);
      }
    }

    setAplicando(false);
    setConfirmandoBloqueio(false);
    setSelecionados(new Set());
    await carregar();

    toast({
      title: `${ok} conta(s) bloqueada(s)`,
      description: erros.length > 0 ? `Falhou em: ${erros.slice(0, 3).join(', ')}${erros.length > 3 ? '…' : ''}` : undefined,
      variant: erros.length > 0 ? 'destructive' : undefined,
    });
  }

  async function dispensar() {
    const ids = [...selecionados];
    if (ids.length === 0) return;
    const { error } = await supabase
      .from('cvcrm_bloqueios_sugeridos')
      .update({ situacao: 'dispensado', decidido_por: user?.id ?? null, decidido_em: new Date().toISOString() })
      .in('id', ids);

    if (error) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
      return;
    }
    setSelecionados(new Set());
    await carregar();
    toast({ title: `${ids.length} sugestão(ões) dispensada(s)`, description: 'Estas contas seguem com acesso.' });
  }

  /** Aponta qual conta do simulador é o gerente detectado — grava o time nela e fecha a pendência. */
  async function vincularGerente(userId: string) {
    if (!vincularAlvo) return;
    setVinculando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('cv-crm-sync', {
        body: { action: 'vincular-gerente', gerente_detectado_id: vincularAlvo.id, user_id: userId },
        headers: session?.access_token ? { Authorization: 'Bearer ' + session.access_token } : {},
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      toast({ title: 'Gerente vinculado', description: `${vincularAlvo.nome} agora aponta para esta conta.` });
      setVincularAlvo(null);
      setBuscaConta('');
      await carregar();
    } catch (error: any) {
      const doServidor = await mensagemDoServidor(error);
      toast({
        title: 'Erro ao vincular',
        description: doServidor ?? error?.message ?? 'Erro desconhecido',
        variant: 'destructive',
        duration: 6000,
      });
    } finally {
      setVinculando(false);
    }
  }

  /** "Ignorar" (times sem gerente a vincular, ex.: Viabilizador) e o "Desfazer" que volta a pendente. */
  async function alterarSituacaoGerente(g: GerenteDetectado, acao: 'ignorar-gerente' | 'reabrir-gerente') {
    setAlternandoSituacao(g.id);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('cv-crm-sync', {
        body: { action: acao, gerente_detectado_id: g.id },
        headers: session?.access_token ? { Authorization: 'Bearer ' + session.access_token } : {},
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      await carregar();
    } catch (error: any) {
      const doServidor = await mensagemDoServidor(error);
      toast({ title: 'Erro', description: doServidor ?? error?.message ?? 'Erro desconhecido', variant: 'destructive', duration: 6000 });
    } finally {
      setAlternandoSituacao(null);
    }
  }

  const alternar = (id: string) =>
    setSelecionados((prev) => {
      const copia = new Set(prev);
      copia.has(id) ? copia.delete(id) : copia.add(id);
      return copia;
    });

  const gerentesPendentes = gerentes.filter((g) => g.situacao === 'pendente');
  const resolvidosCount = gerentes.length - gerentesPendentes.length;
  const gerentesExibidos = mostrarGerentesResolvidos ? gerentes : gerentesPendentes;

  if (carregando) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-5">
      <AndamentoCvConfig podeAgir={podeAgir} />
      {/* Estado da automação — o essencial em uma linha; o histórico completo é opcional */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Clock className="h-5 w-5 text-primary" />
              Sincronização com o CVCRM
            </CardTitle>
            <Button onClick={sincronizarAgora} disabled={sincronizando} className="gap-2">
              {sincronizando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Sincronizar agora
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Roda sozinha uma vez por dia, às 12h — cria contas e atualiza times sem intervenção.
            Bloquear alguém nunca acontece sozinho: sempre passa pela fila abaixo.
          </p>
        </CardHeader>
        <CardContent className="space-y-2">
          {!ultima ? (
            <p className="text-sm text-muted-foreground">Nenhuma execução registrada ainda.</p>
          ) : (
            <>
              <p className="text-sm">
                Última execução: {format(new Date(ultima.iniciada_em), "dd/MM 'às' HH:mm", { locale: ptBR })}
                {' — '}
                {ultima.contas_criadas ?? 0} conta(s) criada(s), {ultima.vinculos_atualizados ?? 0} vínculo(s) atualizado(s)
                {(ultima.falhas ?? 0) > 0 && (
                  <span className="text-destructive">, {ultima.falhas} falha(s)</span>
                )}.
              </p>
              {agendaParada && (
                <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
                  <span>
                    Última execução há {Math.floor(horasDesdeUltima!)}h, e a agenda é diária, às 12h.
                    Vale verificar se o agendamento continua ativo no banco.
                  </span>
                </div>
              )}
              {ultima.busca_completa === false && (
                <div className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
                  <span>
                    A última busca no CVCRM veio incompleta. Nenhuma sugestão de bloqueio foi
                    gerada nessa execução — ausência numa lista truncada não prova desligamento.
                  </span>
                </div>
              )}

              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => setMostrarHistorico((v) => !v)}
              >
                {mostrarHistorico ? 'Ocultar histórico' : `Ver histórico (${execucoes.length} execuções)`}
              </button>

              {mostrarHistorico && (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead>Quando</TableHead>
                      <TableHead>Origem</TableHead>
                      <TableHead className="text-right">Contas criadas</TableHead>
                      <TableHead className="text-right">Vínculos</TableHead>
                      <TableHead className="text-right">Sugestões</TableHead>
                      <TableHead className="text-right">Falhas</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {execucoes.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-sm">
                          {format(new Date(e.iniciada_em), "dd/MM 'às' HH:mm", { locale: ptBR })}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {e.origem === 'agendada' ? 'Automática' : 'Manual'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">{e.contas_criadas ?? 0}</TableCell>
                        <TableCell className="text-right font-mono text-sm">{e.vinculos_atualizados ?? 0}</TableCell>
                        <TableCell className="text-right font-mono text-sm">{e.bloqueios_sugeridos ?? 0}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {(e.falhas ?? 0) > 0
                            ? <span className="text-destructive">{e.falhas}</span>
                            : <span className="text-muted-foreground">0</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Fila de bloqueios */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldBan className="h-5 w-5 text-amber-500" />
              Acessos a revisar
              {sugestoes.length > 0 && (
                <Badge className="bg-amber-100 text-amber-800 border-amber-200">{sugestoes.length}</Badge>
              )}
            </CardTitle>
            {podeAgir && selecionados.size > 0 && (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={dispensar} className="gap-2">
                  <Check className="h-4 w-4" />
                  Manter acesso ({selecionados.size})
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setConfirmandoBloqueio(true)} className="gap-2">
                  <ShieldBan className="h-4 w-4" />
                  Bloquear ({selecionados.size})
                </Button>
              </div>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Contas que a sincronização apontou como fora dos critérios do CVCRM. Nada é bloqueado
            automaticamente — a decisão é sua.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {sugestoes.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhuma pendência.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
  {podeAgir && (
                  <TableHead className="w-10">
                    <Checkbox
                      checked={selecionados.size === sugestoes.length && sugestoes.length > 0}
                      onCheckedChange={(marcado) =>
                        setSelecionados(marcado ? new Set(sugestoes.map((s) => s.id)) : new Set())
                      }
                      aria-label="Selecionar todos"
                    />
                  </TableHead>
                )}
                  <TableHead>Pessoa</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Detectado em</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sugestoes.map((s) => (
                  <TableRow key={s.id} className="hover:bg-muted/30">
                    {podeAgir && (
                      <TableCell>
                        <Checkbox
                          checked={selecionados.has(s.id)}
                          onCheckedChange={() => alternar(s.id)}
                          aria-label={`Selecionar ${s.nome}`}
                        />
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="font-medium text-sm">{s.nome}</div>
                      <div className="text-xs text-muted-foreground">{s.email}</div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-md">{s.motivo}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {format(new Date(s.detectado_em), 'dd/MM/yyyy', { locale: ptBR })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Gerentes vindos do CVCRM */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <UserCog className="h-5 w-5 text-primary" />
            Gerentes no CVCRM
            {gerentesPendentes.length > 0 && (
              <Badge variant="outline">{gerentesPendentes.length} a vincular</Badge>
            )}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Quem o CVCRM aponta como responsável por cada time. O cadastro de gerente lá não traz
            e-mail, então o vínculo com a conta do simulador é feito por você — e vincular dá acesso
            aos dados dos clientes do time inteiro.
          </p>
        </CardHeader>
        <CardContent className={gerentes.length === 0 ? undefined : 'p-0'}>
          {gerentes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum gerente detectado ainda. Rode uma sincronização.
            </p>
          ) : (
            <>
              {resolvidosCount > 0 && (
                <button
                  type="button"
                  className="text-xs text-primary hover:underline px-6 pt-4 pb-2 block"
                  onClick={() => setMostrarGerentesResolvidos((v) => !v)}
                >
                  {mostrarGerentesResolvidos
                    ? 'Mostrar só quem falta decidir'
                    : `Mostrar também os ${resolvidosCount} já decididos`}
                </button>
              )}
              {gerentesExibidos.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted-foreground">
                  Nenhum gerente pendente — todos já foram decididos.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead>Nome no CVCRM</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead>E-mail</TableHead>
                      <TableHead>Situação</TableHead>
                      {podeAgir && <TableHead className="text-right">Ações</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {gerentesExibidos.map((g) => (
                  <TableRow key={g.id} className="hover:bg-muted/30">
                    <TableCell className="font-medium text-sm">{g.nome}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {g.time_nome ?? `Time ${g.idtime}`}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {g.email ?? <span className="italic">não informado pelo CVCRM</span>}
                    </TableCell>
                    <TableCell>
                      {g.situacao === 'vinculado' ? (
                        <div className="space-y-0.5">
                          <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 text-xs">Vinculado</Badge>
                          <p className="text-xs text-muted-foreground">
                            {g.user_id ? (nomesPorUserId.get(g.user_id) ?? 'conta removida') : '—'}
                          </p>
                        </div>
                      ) : g.situacao === 'ignorado' ? (
                        <Badge variant="outline" className="text-xs">Ignorado</Badge>
                      ) : (
                        <Badge variant="outline" className="text-amber-600 text-xs">A vincular</Badge>
                      )}
                    </TableCell>
                    {podeAgir && (
                      <TableCell className="text-right">
                        {g.situacao === 'pendente' && (
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="outline" size="sm" className="h-7 text-xs gap-1"
                              onClick={() => setVincularAlvo(g)}>
                              <Link2 className="h-3 w-3" /> Vincular
                            </Button>
                            <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground"
                              disabled={alternandoSituacao === g.id}
                              onClick={() => alterarSituacaoGerente(g, 'ignorar-gerente')}>
                              {alternandoSituacao === g.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Ignorar'}
                            </Button>
                          </div>
                        )}
                        {g.situacao === 'vinculado' && (
                          <Button variant="ghost" size="sm" className="h-7 text-xs"
                            onClick={() => setVincularAlvo(g)}>
                            Trocar vínculo
                          </Button>
                        )}
                        {g.situacao === 'ignorado' && (
                          <Button variant="ghost" size="sm" className="h-7 text-xs"
                            disabled={alternandoSituacao === g.id}
                            onClick={() => alterarSituacaoGerente(g, 'reabrir-gerente')}>
                            {alternandoSituacao === g.id ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Desfazer'}
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                </TableBody>
                </Table>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Empreendimentos sem cadastro de cálculo */}
      {empreendimentosPendentes.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="h-5 w-5 text-amber-500" />
              Empreendimentos a cadastrar
              <Badge className="bg-amber-100 text-amber-800 border-amber-200">
                {empreendimentosPendentes.length}
              </Badge>
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Vieram do CVCRM e já aparecem no mapa de disponibilidade, mas ainda não podem ser
              simulados: faltam a data de início e a curva de evolução de obra, que o CVCRM não
              fornece e são cadastradas na aba Empreendimentos.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>Empreendimento</TableHead>
                  <TableHead>ID no CVCRM</TableHead>
                  <TableHead>Falta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {empreendimentosPendentes.map((e) => (
                  <TableRow key={e.id_empreendimento} className="hover:bg-muted/30">
                    <TableCell className="font-medium text-sm">{e.nome}</TableCell>
                    <TableCell className="text-sm text-muted-foreground font-mono">{e.id_empreendimento}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      Data de início e evolução de obra
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Vincular gerente a uma conta */}
      <Dialog open={!!vincularAlvo} onOpenChange={(open) => { if (!open && !vinculando) { setVincularAlvo(null); setBuscaConta(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Vincular {vincularAlvo?.nome}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground -mt-2">
            Time: {vincularAlvo?.time_nome ?? `Time ${vincularAlvo?.idtime}`}. Escolha qual conta do
            simulador é esta pessoa — o time é gravado nela na hora.
          </p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome ou e-mail…"
              value={buscaConta}
              onChange={(e) => setBuscaConta(e.target.value)}
              className="pl-10"
              autoFocus
            />
          </div>
          <div className="max-h-72 overflow-y-auto space-y-1">
            {contasCandidatas
              .filter((c) => {
                const termo = buscaConta.trim().toLowerCase();
                return !termo || c.full_name.toLowerCase().includes(termo) || c.email.toLowerCase().includes(termo);
              })
              .map((c) => (
                <button
                  key={c.user_id}
                  type="button"
                  disabled={vinculando}
                  onClick={() => vincularGerente(c.user_id)}
                  className="w-full flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-muted/50 disabled:opacity-50"
                >
                  <span>
                    <span className="font-medium">{c.full_name}</span>
                    <span className="text-muted-foreground"> · {c.email}</span>
                  </span>
                  {vincularAlvo?.user_id === c.user_id && <Check className="h-4 w-4 text-emerald-600 flex-shrink-0" />}
                </button>
              ))}
            {contasCandidatas.length === 0 && (
              <p className="text-sm text-muted-foreground py-4 text-center">
                Nenhuma conta fora do perfil Corretor cadastrada ainda.
              </p>
            )}
          </div>
          {vinculando && (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground py-1">
              <Loader2 className="h-4 w-4 animate-spin" /> Vinculando…
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmandoBloqueio} onOpenChange={setConfirmandoBloqueio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Bloquear {selecionados.size} conta(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              As pessoas perdem o acesso ao simulador imediatamente. As simulações que já fizeram
              são preservadas. Você pode desbloquear depois no painel de Usuários.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={aplicando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); aplicarBloqueios(); }}
              disabled={aplicando}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {aplicando && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Bloquear
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
