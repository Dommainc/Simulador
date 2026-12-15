import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { getUserFriendlyError } from '@/lib/errorHandler';
import {
  CONFIG_RESERVA_PADRAO,
  carregarConfigsReserva,
  configuracaoCompleta,
  normalizarConfigReserva,
  podeConfigurarReservaCv,
  reservaCvDisponivel,
  salvarConfigReserva,
} from '@/lib/reservaCvConfig';

interface Props {
  empreendimentoId: string;
}

/**
 * Como a reserva deste empreendimento é criada no CV: tabela de preço, tipo de venda e se
 * a criação é automática quando todos assinam. Por ora guardado só no ambiente local.
 */
export function ReservaCvConfigForm({ empreendimentoId }: Props) {
  const { toast } = useToast();
  const { can } = useAuth();
  const [tabela, setTabela] = useState('');
  const [tipoVenda, setTipoVenda] = useState('');
  const [automatica, setAutomatica] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    carregarConfigsReserva()
      .then((todas) => {
        if (!ativo) return;
        const c = todas[empreendimentoId] ?? CONFIG_RESERVA_PADRAO;
        setTabela(c.idtabela?.toString() ?? '');
        setTipoVenda(c.idtipovenda?.toString() ?? '');
        setAutomatica(c.automatica);
      })
      .catch(() => ativo && toast({ title: 'Não foi possível ler a configuração da reserva', variant: 'destructive' }))
      .finally(() => ativo && setCarregando(false));
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empreendimentoId]);

  if (!reservaCvDisponivel || !podeConfigurarReservaCv(can)) return null;

  const rascunho = normalizarConfigReserva({ idtabela: tabela, idtipovenda: tipoVenda, automatica });
  const completa = configuracaoCompleta(rascunho);

  const salvar = async () => {
    setSalvando(true);
    try {
      const salvo = await salvarConfigReserva(empreendimentoId, rascunho);
      setAutomatica(salvo.automatica);
      toast({ title: 'Configuração da reserva salva' });
    } catch (error: unknown) {
      toast({ title: 'Erro ao salvar', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="px-4 py-3 border-b space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Reserva no CV</p>
          <p className="text-xs text-muted-foreground">
            Tabela de preço e tipo de venda usados ao criar a reserva depois que todos assinam. Salvo só neste computador por enquanto.
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={salvar} disabled={salvando || carregando}>
          {salvando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
          Salvar
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div className="space-y-1">
          <Label className="text-xs">Código da tabela de preço (CV)</Label>
          <Input value={tabela} onChange={(e) => setTabela(e.target.value)} inputMode="numeric" placeholder="ex.: 55" disabled={carregando} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Código do tipo de venda (CV)</Label>
          <Input value={tipoVenda} onChange={(e) => setTipoVenda(e.target.value)} inputMode="numeric" placeholder="ex.: 3" disabled={carregando} />
        </div>
        <div className="flex items-center gap-2 sm:col-span-2 pb-2">
          <Switch id={`auto-${empreendimentoId}`} checked={automatica && completa} onCheckedChange={setAutomatica} disabled={!completa || carregando} />
          <Label htmlFor={`auto-${empreendimentoId}`} className="text-xs">
            Criar a reserva automaticamente quando todos assinarem
            {!completa && <span className="block text-muted-foreground">Preencha a tabela e o tipo de venda para ligar.</span>}
          </Label>
        </div>
      </div>
    </div>
  );
}
