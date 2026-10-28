import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { podeCancelarSimulacao, validarMotivoCancelamento } from '@/lib/cancelarSimulacao';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export interface AlvoCancelamento {
  id: string;
  cliente_nome: string;
  status: string;
}

interface Props {
  simulacao: AlvoCancelamento | null;
  onClose: () => void;
  onCancelada: (id: string) => void;
}

export function CancelarSimulacaoDialog({ simulacao, onClose, onCancelada }: Props) {
  const { can } = useAuth();
  const { toast } = useToast();
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const permitido = podeCancelarSimulacao(can, simulacao?.status);

  useEffect(() => { setMotivo(''); setErro(null); }, [simulacao?.id]);

  async function cancelar() {
    if (!simulacao || !permitido || salvando) return;
    setErro(null);
    try {
      const texto = validarMotivoCancelamento(motivo);
      setSalvando(true);
      // O banco valida a permissão e registra usuário/data; o filtro impede cancelar um estado desatualizado.
      const { data, error } = await supabase.from('simulacoes')
        .update({ status: 'cancelada', motivo_cancelamento: texto })
        .eq('id', simulacao.id).eq('status', 'aprovada')
        .select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('A simulação mudou de status ou você não tem acesso. Atualize a lista.');
      onCancelada(data.id);
      onClose();
      toast({ title: 'Simulação cancelada', description: 'O motivo e o responsável foram registrados no histórico.' });
    } catch (error: unknown) {
      const falha = error as { code?: string; message?: string };
      setErro(error instanceof Error || falha?.code === '42501'
        ? falha.message || 'Não foi possível cancelar.'
        : 'Não foi possível cancelar a simulação. Tente novamente.');
    } finally { setSalvando(false); }
  }

  return (
    <Dialog open={!!simulacao && permitido} onOpenChange={(aberto) => { if (!aberto && !salvando) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-lg" onEscapeKeyDown={(e) => { if (salvando) e.preventDefault(); }} onInteractOutside={(e) => { if (salvando) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>Cancelar simulação aprovada?</DialogTitle>
          <DialogDescription>
            {simulacao?.cliente_nome}. A simulação ficará somente leitura, com status Cancelada.
            O histórico será preservado e não será possível emitir um novo PDF oficial.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="motivo-cancelamento">Motivo do cancelamento</Label>
          <Textarea id="motivo-cancelamento" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} rows={4} disabled={salvando} placeholder="Informe por que a simulação deve ser cancelada" />
          <p className="text-right text-xs text-muted-foreground">{motivo.length}/500</p>
          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={salvando}>Voltar</Button>
          <Button variant="destructive" onClick={cancelar} disabled={salvando || !motivo.trim()}>
            {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar cancelamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
