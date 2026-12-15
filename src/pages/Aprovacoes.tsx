import { SimulacaoAcoesDialog } from '@/components/simulacoes/SimulacaoAcoesDialog';
import { CabecalhoPagina } from '@/components/layout/shell/CabecalhoPagina';
import { FluxoParaRevisao } from '@/components/simulacoes/FluxoParaRevisao';
import { useEffect, useState, useCallback } from 'react';
import type { ProSolutoFlowRow } from '@/lib/proSolutoCalculations';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Loader2, ClipboardCheck, Eye, CheckCircle2, XCircle, Search } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { patchAprovar, patchRejeitar } from '@/lib/simulacaoStatus';
import { rotuloDoTipo, tipoDaSimulacao, type TipoVenda } from '@/lib/tiposDeVenda';

const TOM_DO_TIPO: Record<TipoVenda, string> = {
  normal: 'bg-slate-100 text-slate-700',
  futura: 'bg-amber-100 text-amber-800',
  direta: 'bg-violet-100 text-violet-800',
};

/** Etiqueta do tipo de venda (Financiada, Futura ou Direta) para a fila de aprovação. */
function EtiquetaTipo({ params }: { params: any }) {
  const tipo = tipoDaSimulacao(params);
  return (
    <span className={`inline-flex flex-none rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${TOM_DO_TIPO[tipo]}`}>
      {rotuloDoTipo(tipo)}
    </span>
  );
}

interface SimulacaoPendente {
  id: string;
  created_at: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  dados_completos: any;
  user_id: string;
}

const formatCurrency = (v: number | null) =>
  v == null
    ? '—'
    : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const Aprovacoes = () => {
  const { user, podeAprovar } = useAuth();
  const { toast } = useToast();
  const [simulacoes, setSimulacoes] = useState<SimulacaoPendente[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // Salvando o fluxo ajustado junto com a aprovação.
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  // Quem enviou cada simulação para aprovação (id da simulação → nome).
  const [remetentes, setRemetentes] = useState<Record<string, string>>({});

  // Approve dialog
  const [approveTarget, setApproveTarget] = useState<string | null>(null);

  // Reject dialog
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState('');
  const [rejectLoading, setRejectLoading] = useState(false);

  // Filtros
  const [search, setSearch] = useState('');
  const [filterEmp, setFilterEmp] = useState('');
  const [selecionadaId, setSelecionadaId] = useState<string | null>(null);
  // Simulação cuja tabela do fluxo está aberta abaixo do detalhe.
  const [revisandoId, setRevisandoId] = useState<string | null>(null);

  // Quem enviou: o autor do evento "enviada" no histórico, quando a pessoa pode
  // lê-lo (inclui quem enviou por outra pessoa, pelo painel); senão, o dono da
  // simulação, que é quem envia pelo caminho normal — as enviadas antes do
  // histórico existir só têm essa informação. Falha aqui nunca derruba a lista.
  const carregarRemetentes = async (pendentes: SimulacaoPendente[]) => {
    if (pendentes.length === 0) return;
    try {
      const ids = pendentes.map((s) => s.id);
      const donos = [...new Set(pendentes.map((s) => s.user_id).filter(Boolean))];
      const [{ data: eventos }, { data: perfis }] = await Promise.all([
        supabase
          .from('simulacao_historico')
          .select('simulacao_id, usuario_nome, criado_em')
          .eq('evento', 'enviada')
          .in('simulacao_id', ids)
          .order('criado_em', { ascending: false }),
        supabase.from('profiles').select('user_id, full_name').in('user_id', donos),
      ]);

      const nomeDoDono = new Map((perfis ?? []).map((p) => [p.user_id, p.full_name]));
      const doHistorico = new Map<string, string>();
      for (const e of eventos ?? []) {
        if (e.usuario_nome && !doHistorico.has(e.simulacao_id)) doHistorico.set(e.simulacao_id, e.usuario_nome);
      }

      const mapa: Record<string, string> = {};
      for (const s of pendentes) {
        const nome = doHistorico.get(s.id) ?? nomeDoDono.get(s.user_id);
        if (nome) mapa[s.id] = nome;
      }
      setRemetentes(mapa);
    } catch {
      // Sem nomes a coluna mostra "—"; a lista de aprovação segue funcionando.
    }
  };

  const fetchSimulacoes = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('simulacoes')
        .select('id, created_at, cliente_nome, empreendimento, valor_venda, pro_soluto_final, dados_completos, user_id')
        .eq('status', 'aguardando_aprovacao')
        .order('created_at', { ascending: false });

      if (error) throw error;
      const pendentes = (data as SimulacaoPendente[]) || [];
      setSimulacoes(pendentes);
      carregarRemetentes(pendentes);
    } catch {
      toast({ title: 'Erro ao carregar', description: 'Não foi possível carregar as simulações pendentes.', variant: 'destructive', duration: 5000 });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchSimulacoes();
  }, [fetchSimulacoes]);

  // Revisar a prévia abre a tabela do fluxo logo abaixo (sem baixar PDF); de novo, fecha.
  const handleRevisar = (sim: SimulacaoPendente) => {
    if (!sim.dados_completos) {
      toast({ title: 'Sem dados', description: 'Esta simulação não possui dados para mostrar o fluxo.', variant: 'destructive', duration: 5000 });
      return;
    }
    const abrir = revisandoId !== sim.id;
    setRevisandoId(abrir ? sim.id : null);
    if (abrir) setTimeout(() => document.getElementById('fluxo-revisao')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const handleAprovar = async (id: string) => {
    if (!user) {
      toast({ title: 'Sessão expirada', description: 'Entre novamente para aprovar.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      const { error } = await supabase
        .from('simulacoes')
        .update(patchAprovar(user.id))
        .eq('id', id);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== id));
      toast({ title: 'Simulação aprovada', description: 'A simulação foi aprovada com sucesso.' });
    } catch {
      toast({ title: 'Erro ao aprovar', description: 'Não foi possível aprovar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setApproveTarget(null);
    }
  };

  /**
   * Grava o fluxo com as entradas distribuídas e aprova, num único update.
   * O banco só aceita essa mudança de conteúdo junto com a aprovação (ver a migração do aprovador).
   */
  const handleSalvarEAprovar = async (sim: SimulacaoPendente, fluxoEditado: ProSolutoFlowRow[]) => {
    if (!user) {
      toast({ title: 'Sessão expirada', description: 'Entre novamente para aprovar.', variant: 'destructive', duration: 5000 });
      return;
    }
    setSalvandoEdicao(true);
    try {
      const dadosAtualizados = { ...(sim.dados_completos ?? {}), flow: fluxoEditado };
      const { error } = await supabase
        .from('simulacoes')
        .update({ dados_completos: dadosAtualizados as any, ...patchAprovar(user.id) })
        .eq('id', sim.id);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== sim.id));
      setRevisandoId(null);
      toast({ title: 'Simulação aprovada', description: 'O fluxo foi ajustado e a simulação aprovada.' });
    } catch {
      toast({ title: 'Erro ao salvar', description: 'Não foi possível salvar o fluxo. Nada foi aprovado.', variant: 'destructive', duration: 5000 });
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const handleRejeitar = async () => {
    if (!rejectTarget) return;
    if (!motivoRejeicao.trim()) {
      toast({ title: 'Motivo obrigatório', description: 'Informe o motivo da rejeição.', variant: 'destructive', duration: 5000 });
      return;
    }
    setRejectLoading(true);
    try {
      const { error } = await supabase
        .from('simulacoes')
        .update(patchRejeitar(motivoRejeicao.trim()))
        .eq('id', rejectTarget);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== rejectTarget));
      toast({ title: 'Simulação rejeitada', description: 'A simulação foi rejeitada.' });
    } catch {
      toast({ title: 'Erro ao rejeitar', description: 'Não foi possível rejeitar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setRejectLoading(false);
      setRejectTarget(null);
      setMotivoRejeicao('');
    }
  };

  const simulacoesFiltradas = simulacoes.filter((s) => {
    const q = search.toLowerCase();
    const matchSearch = !q || s.cliente_nome?.toLowerCase().includes(q);
    const matchEmp = !filterEmp || (s.empreendimento ?? '').toLowerCase().includes(filterEmp.toLowerCase());
    return matchSearch && matchEmp;
  });

  // Simulação em destaque no painel de detalhe: a escolhida, ou a primeira da fila.
  const selecionada = simulacoesFiltradas.find((s) => s.id === selecionadaId) ?? simulacoesFiltradas[0];
  const unidadeDe = (s: { dados_completos?: any }) =>
    [s.dados_completos?.property?.block, s.dados_completos?.property?.unit].filter(Boolean).join(' · ');

  // Lista única de empreendimentos para o select
  const empreendimentos = Array.from(new Set(simulacoes.map((s) => s.empreendimento).filter(Boolean))) as string[];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <CabecalhoPagina
        sobretitulo="Fluxo de aprovação"
        titulo="Aprovações"
        descricao="Simulações aguardando sua aprovação."
      />

      {/* Filtros */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por cliente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={filterEmp}
          onChange={(e) => setFilterEmp(e.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring min-w-[180px]"
        >
          <option value="">Todos os empreendimentos</option>
          {empreendimentos.map((emp) => (
            <option key={emp} value={emp}>{emp}</option>
          ))}
        </select>
        {(search || filterEmp) && (
          <button
            onClick={() => { setSearch(''); setFilterEmp(''); }}
            className="text-sm text-muted-foreground hover:text-foreground underline"
          >
            Limpar filtros
          </button>
        )}
        <span className="text-sm text-muted-foreground ml-auto">
          {simulacoesFiltradas.length} de {simulacoes.length} simulação(ões)
        </span>
      </div>

      {simulacoesFiltradas.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 py-20 px-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 mb-5">
            <ClipboardCheck className="h-7 w-7 text-primary" />
          </div>
          <h3 className="font-semibold text-lg text-foreground">
            {search || filterEmp ? 'Nenhuma simulação encontrada' : 'Nenhuma simulação pendente'}
          </h3>
          <p className="text-muted-foreground text-sm mt-2">
            {search || filterEmp ? 'Tente ajustar os filtros.' : 'Não há simulações aguardando aprovação no momento.'}
          </p>
        </div>
      ) : (
        <>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          {/* Fila: uma linha por simulação aguardando decisão */}
          <div className="flex flex-col gap-2.5">
            {simulacoesFiltradas.map((sim) => {
              const ativa = selecionada?.id === sim.id;
              return (
                <button
                  key={sim.id}
                  type="button"
                  onClick={() => setSelecionadaId(sim.id)}
                  aria-pressed={ativa}
                  className={`flex flex-col gap-2 rounded-2xl border bg-white p-4 text-left transition ${
                    ativa
                      ? 'border-[#1d3658] shadow-[0_10px_24px_-16px_rgba(29,54,88,.6)]'
                      : 'border-[#d6e3f5] hover:border-[#b9cfee]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className={`truncate text-[14.5px] ${ativa ? 'font-bold text-[#1d3658]' : 'font-semibold text-[#14223d]'}`}>
                      {sim.cliente_nome}
                    </span>
                    <span className="flex-none text-[12px] text-[#5a6f92]">
                      {format(new Date(sim.created_at), 'dd/MM', { locale: ptBR })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <EtiquetaTipo params={sim.dados_completos?.simulation_params} />
                    <span className="truncate text-[12.5px] text-[#44587c]">
                      {[sim.empreendimento, unidadeDe(sim)].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[12.5px] text-[#5a6f92]">por {remetentes[sim.id] || '—'}</span>
                    <span className="flex-none text-[14px] font-bold tabular-nums text-[#14223d]">{formatCurrency(sim.valor_venda)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detalhe da simulação em destaque, com as decisões */}
          {selecionada && (
            <section className="sticky top-4 flex flex-col overflow-hidden rounded-[18px] border border-[#d6e3f5] bg-white">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e4edf9] px-6 py-5">
                <div className="min-w-0">
                  <h2 className="text-[20px] font-bold tracking-[-0.01em] text-[#14223d]">{selecionada.cliente_nome}</h2>
                  <div className="mt-1 text-[13px] text-[#5a6f92]">
                    {unidadeDe(selecionada) || 'Sem unidade'} · enviada por{' '}
                    <b className="font-semibold text-[#14223d]">{remetentes[selecionada.id] || '—'}</b> em{' '}
                    {format(new Date(selecionada.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[12px] text-[#5a6f92]">Valor de venda</div>
                  <div className="text-[24px] font-bold tracking-[-0.02em] text-[#1d3658]">{formatCurrency(selecionada.valor_venda)}</div>
                </div>
              </div>

              <div className="flex flex-col gap-[18px] px-6 py-5">
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: 'Tipo de venda', valor: rotuloDoTipo(tipoDaSimulacao(selecionada.dados_completos?.simulation_params)) },
                    { label: 'Empreendimento', valor: selecionada.empreendimento || '—' },
                    { label: 'Unidade', valor: unidadeDe(selecionada) || '—' },
                    {
                      label: 'Modalidade',
                      valor: (selecionada.dados_completos as any)?.simulation_params?.modalidade || '—',
                    },
                  ].map((k) => (
                    <div key={k.label} className="flex flex-col gap-1 rounded-xl border border-[#e4edf9] px-3.5 py-3">
                      <span className="text-[12px] text-[#5a6f92]">{k.label}</span>
                      <span className="text-[15px] font-semibold text-[#14223d]">{k.valor}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#e4edf9] pt-5">
                  <button
                    type="button"
                    onClick={() => handleRevisar(selecionada)}
                    className="flex h-11 items-center gap-2 rounded-[12px] border border-[#c9d9f0] bg-white px-4 text-[14px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]"
                  >
                    <Eye className="h-4 w-4" />
                    {revisandoId === selecionada.id ? 'Ocultar prévia' : 'Revisar prévia'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setRejectTarget(selecionada.id); setMotivoRejeicao(''); }}
                    className="flex h-11 items-center gap-2 rounded-[12px] border border-[#f0b9b4] bg-white px-4 text-[14px] font-semibold text-[#b42318] hover:bg-[#fdf3f2]"
                  >
                    <XCircle className="h-4 w-4" />
                    Rejeitar
                  </button>
                  <button
                    type="button"
                    onClick={() => setApproveTarget(selecionada.id)}
                    className="flex h-11 items-center gap-2 rounded-[12px] bg-[#2c5fb3] px-[18px] text-[14px] font-semibold text-white shadow-[0_8px_18px_-10px_rgba(29,54,88,.7)] hover:bg-[#1d3658]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Aprovar
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>

        {selecionada && revisandoId === selecionada.id && (
          <div id="fluxo-revisao" className="mt-5 scroll-mt-4">
            <FluxoParaRevisao
              key={selecionada.id}
              dados={selecionada.dados_completos}
              edicao={
                podeAprovar && selecionada.pro_soluto_final != null
                  ? {
                      proSolutoTotal: selecionada.pro_soluto_final,
                      salvando: salvandoEdicao,
                      onAprovar: (fluxo) => handleSalvarEAprovar(selecionada, fluxo),
                    }
                  : undefined
              }
            />
          </div>
        )}
        </>
      )}

      {/* Approve Confirmation Dialog */}
      <AlertDialog open={!!approveTarget} onOpenChange={(o) => !o && setApproveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar aprovação</AlertDialogTitle>
            <AlertDialogDescription>
              Ao aprovar, o corretor poderá baixar a versão oficial desta simulação. Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 hover:bg-emerald-700"
              onClick={() => approveTarget && handleAprovar(approveTarget)}
            >
              Aprovar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reject Dialog */}
      <Dialog open={!!rejectTarget} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar simulação</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="motivo">Motivo da rejeição <span className="text-destructive">*</span></Label>
            <Textarea
              id="motivo"
              placeholder="Descreva o motivo da rejeição..."
              maxLength={500}
              value={motivoRejeicao}
              onChange={(e) => setMotivoRejeicao(e.target.value)}
              rows={4}
            />
            <p className="text-xs text-muted-foreground text-right">{motivoRejeicao.length}/500</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Cancelar</Button>
            <Button
              variant="destructive"
              disabled={!motivoRejeicao.trim() || rejectLoading}
              onClick={handleRejeitar}
            >
              {rejectLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Rejeitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Aprovacoes;
