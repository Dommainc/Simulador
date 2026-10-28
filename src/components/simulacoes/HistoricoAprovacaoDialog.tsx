import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ArrowRight, CheckCircle2, ChevronDown, FileText, Loader2, Send, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { diffSimulacao, type GrupoMudancas } from '@/lib/diffSimulacao';

interface EventoHistorico {
  id: string;
  evento: string;
  usuario_nome: string | null;
  motivo: string | null;
  criado_em: string;
}

interface Alteracao {
  historico_id: string;
  antes: unknown;
  depois: unknown;
}

const EVENTOS: Record<string, { rotulo: string; icone: typeof Send; classe: string }> = {
  enviada: { rotulo: 'Enviada para aprovação', icone: Send, classe: 'text-amber-600 bg-amber-100' },
  editada: { rotulo: 'Alterada após salvar', icone: FileText, classe: 'text-blue-600 bg-blue-100' },
  aprovada: { rotulo: 'Aprovada', icone: CheckCircle2, classe: 'text-emerald-600 bg-emerald-100' },
  rejeitada: { rotulo: 'Rejeitada', icone: XCircle, classe: 'text-red-600 bg-red-100' },
  cancelada: { rotulo: 'Simulação cancelada', icone: XCircle, classe: 'text-slate-700 bg-slate-100' },
  voltou_a_rascunho: { rotulo: 'Voltou a rascunho', icone: FileText, classe: 'text-muted-foreground bg-muted' },
};

interface HistoricoAprovacaoDialogProps {
  simulacaoId: string | null;
  onClose: () => void;
}

function ListaMudancas({ grupos }: { grupos: GrupoMudancas[] }) {
  if (grupos.length === 0) {
    return <p className="text-xs text-muted-foreground">Salvo sem mudança nos campos acompanhados.</p>;
  }
  return (
    <div className="space-y-3">
      {grupos.map((g) => {
        const linhas = (
          <ul className="divide-y rounded-md border text-xs">
            {g.mudancas.map((m, i) => (
              <li key={i} className="grid grid-cols-1 gap-1 px-2.5 py-1.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,5fr)] sm:gap-3">
                <span className="font-medium text-foreground">{m.campo}</span>
                <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="break-words text-muted-foreground line-through decoration-muted-foreground/40">{m.de}</span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="break-words font-medium text-foreground">{m.para}</span>
                </span>
              </li>
            ))}
          </ul>
        );
        return g.recolhido ? (
          <details key={g.titulo} className="group">
            <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
              {g.titulo}
            </summary>
            <div className="mt-1.5">{linhas}</div>
          </details>
        ) : (
          <div key={g.titulo}>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.titulo}</p>
            {linhas}
          </div>
        );
      })}
    </div>
  );
}

export function HistoricoAprovacaoDialog({ simulacaoId, onClose }: HistoricoAprovacaoDialogProps) {
  const { can } = useAuth();
  // O "de → para" é permissão própria (Administrador); o banco também recusa a leitura sem ela.
  const verDetalhes = can('simulacoes.ver_alteracoes');
  const [eventos, setEventos] = useState<EventoHistorico[]>([]);
  const [alteracoes, setAlteracoes] = useState<Record<string, Alteracao>>({});
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!simulacaoId) return;
    let cancelado = false;
    setCarregando(true);
    setErro(false);
    setEventos([]);
    setAlteracoes({});
    setAbertos(new Set());

    const historico = supabase
      .from('simulacao_historico')
      .select('id, evento, usuario_nome, motivo, criado_em')
      .eq('simulacao_id', simulacaoId)
      .order('criado_em', { ascending: false });
    // Falha aqui (sem permissão, tabela ainda não criada) só deixa os eventos sem detalhe.
    const detalhes = verDetalhes
      ? supabase.from('simulacao_alteracoes').select('historico_id, antes, depois').eq('simulacao_id', simulacaoId)
      : Promise.resolve({ data: [] as Alteracao[], error: null });

    Promise.all([historico, detalhes]).then(([h, d]) => {
      if (cancelado) return;
      if (h.error) setErro(true);
      else setEventos(h.data ?? []);
      if (!d.error) {
        setAlteracoes(Object.fromEntries((d.data ?? []).map((a) => [a.historico_id, a as Alteracao])));
      }
      setCarregando(false);
    });

    return () => { cancelado = true; };
  }, [simulacaoId, verDetalhes]);

  const diffs = useMemo(
    () => Object.fromEntries(Object.entries(alteracoes).map(([id, a]) => [id, diffSimulacao(a.antes, a.depois)])),
    [alteracoes],
  );

  const alternar = (id: string) =>
    setAbertos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={!!simulacaoId} onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent className={verDetalhes ? 'max-w-2xl' : 'max-w-md'}>
        <DialogHeader>
          <DialogTitle>Histórico da simulação</DialogTitle>
        </DialogHeader>

        {carregando ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : erro ? (
          <p className="py-6 text-center text-sm text-destructive">Não foi possível carregar o histórico.</p>
        ) : eventos.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum registro de aprovação para esta simulação.
          </p>
        ) : (
          <ol className="max-h-[65vh] space-y-4 overflow-y-auto py-2 pr-1">
            {eventos.map((e) => {
              const meta = EVENTOS[e.evento] ?? EVENTOS.voltou_a_rascunho;
              const Icone = meta.icone;
              const editada = e.evento === 'editada';
              const diff = diffs[e.id];
              return (
                <li key={e.id} className="flex gap-3">
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${meta.classe}`}>
                    <Icone className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{meta.rotulo}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.usuario_nome || 'Autor não registrado'} ·{' '}
                      {format(new Date(e.criado_em), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                    </p>
                    {e.motivo && !(editada && diff) && (
                      <p className={`mt-1 break-words text-xs ${editada ? 'text-muted-foreground' : 'text-red-700'}`}>
                        {editada ? e.motivo : `Motivo: ${e.motivo}`}
                      </p>
                    )}
                    {editada && verDetalhes && (
                      diff ? (
                        <div className="mt-1.5">
                          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => alternar(e.id)}>
                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abertos.has(e.id) ? 'rotate-180' : ''}`} />
                            {abertos.has(e.id) ? 'Ocultar alterações' : 'Ver alterações'}
                          </Button>
                          {abertos.has(e.id) && <div className="mt-2"><ListaMudancas grupos={diff} /></div>}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs italic text-muted-foreground">Detalhes não registrados para esta alteração.</p>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
