import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CheckCircle2, FileText, Loader2, Send, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface EventoHistorico {
  id: string;
  evento: string;
  usuario_nome: string | null;
  motivo: string | null;
  criado_em: string;
}

const EVENTOS: Record<string, { rotulo: string; icone: typeof Send; classe: string }> = {
  enviada: { rotulo: 'Enviada para aprovação', icone: Send, classe: 'text-amber-600 bg-amber-100' },
  editada: { rotulo: 'Alterada após salvar', icone: FileText, classe: 'text-blue-600 bg-blue-100' },
  aprovada: { rotulo: 'Aprovada', icone: CheckCircle2, classe: 'text-emerald-600 bg-emerald-100' },
  rejeitada: { rotulo: 'Rejeitada', icone: XCircle, classe: 'text-red-600 bg-red-100' },
  voltou_a_rascunho: { rotulo: 'Voltou a rascunho', icone: FileText, classe: 'text-muted-foreground bg-muted' },
};

interface HistoricoAprovacaoDialogProps {
  simulacaoId: string | null;
  onClose: () => void;
}

export function HistoricoAprovacaoDialog({ simulacaoId, onClose }: HistoricoAprovacaoDialogProps) {
  const [eventos, setEventos] = useState<EventoHistorico[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!simulacaoId) return;
    let cancelado = false;
    setCarregando(true);
    setErro(false);
    setEventos([]);

    supabase
      .from('simulacao_historico')
      .select('id, evento, usuario_nome, motivo, criado_em')
      .eq('simulacao_id', simulacaoId)
      .order('criado_em', { ascending: false })
      .then(({ data, error }) => {
        if (cancelado) return;
        if (error) setErro(true);
        else setEventos(data ?? []);
        setCarregando(false);
      });

    return () => { cancelado = true; };
  }, [simulacaoId]);

  return (
    <Dialog open={!!simulacaoId} onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent className="max-w-md">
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
          <ol className="max-h-[60vh] space-y-4 overflow-y-auto py-2">
            {eventos.map((e) => {
              const meta = EVENTOS[e.evento] ?? EVENTOS.voltou_a_rascunho;
              const Icone = meta.icone;
              return (
                <li key={e.id} className="flex gap-3">
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${meta.classe}`}>
                    <Icone className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{meta.rotulo}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.usuario_nome || 'Autor não registrado'} ·{' '}
                      {format(new Date(e.criado_em), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                    </p>
                    {e.motivo && (
                      <p className={`mt-1 break-words text-xs ${e.evento === 'editada' ? 'text-muted-foreground' : 'text-red-700'}`}>
                        {e.evento === 'editada' ? e.motivo : `Motivo: ${e.motivo}`}
                      </p>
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
