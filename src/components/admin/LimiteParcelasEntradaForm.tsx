import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { getUserFriendlyError } from '@/lib/errorHandler';
import { LIMITE_MAXIMO_PARCELAS_ENTRADA, LIMITE_PADRAO_PARCELAS_ENTRADA } from '@/lib/parcelasEntrada';

interface Props {
  empreendimento: {
    id: string;
    max_parcelas_entrada: number | null;
  };
  onSalvo: () => void;
}

/**
 * Limite de parcelas de entrada (pró-soluto) do empreendimento. Campo vazio usa o
 * padrão do sistema; o teto é 100.
 */
export function LimiteParcelasEntradaForm({ empreendimento, onSalvo }: Props) {
  const { toast } = useToast();
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setValor(empreendimento.max_parcelas_entrada?.toString() ?? '');
  }, [empreendimento.id, empreendimento.max_parcelas_entrada]);

  const salvar = async () => {
    const texto = valor.trim();
    let limite: number | null = null;
    if (texto !== '') {
      limite = Number(texto);
      if (!Number.isInteger(limite) || limite < 1 || limite > LIMITE_MAXIMO_PARCELAS_ENTRADA) {
        toast({
          title: 'Limite inválido',
          description: `Informe um número inteiro entre 1 e ${LIMITE_MAXIMO_PARCELAS_ENTRADA}.`,
          variant: 'destructive',
        });
        return;
      }
    }
    setSalvando(true);
    try {
      const { error } = await supabase
        .from('empreendimentos')
        .update({ max_parcelas_entrada: limite })
        .eq('id', empreendimento.id);
      if (error) throw error;
      toast({ title: 'Limite de parcelas salvo' });
      onSalvo();
    } catch (error: unknown) {
      toast({ title: 'Erro ao salvar o limite', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="px-4 py-3 border-b space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Limite de parcelas de entrada (pró-soluto)</p>
          <p className="text-xs text-muted-foreground">
            Número máximo de parcelas que uma simulação deste empreendimento pode ter. Vazio = {LIMITE_PADRAO_PARCELAS_ENTRADA}.
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={salvar} disabled={salvando}>
          {salvando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
          Salvar limite
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="space-y-1">
          <Label className="text-xs">Máximo de parcelas (1 a {LIMITE_MAXIMO_PARCELAS_ENTRADA})</Label>
          <Input
            type="number"
            min={1}
            max={LIMITE_MAXIMO_PARCELAS_ENTRADA}
            step={1}
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder={String(LIMITE_PADRAO_PARCELAS_ENTRADA)}
            inputMode="numeric"
          />
        </div>
      </div>
    </div>
  );
}
