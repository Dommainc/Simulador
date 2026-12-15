import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Card, CardContent } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { definirAgenteAtivo, estadoDoAgente, lerConfigConferencia, type ConfigConferencia } from '@/lib/conferenciaConfig';

/**
 * Liga e desliga (pausa e retoma) a conferência automática de documentos. Todo mundo que vê a
 * aba enxerga o estado; só quem tem `conferencia_cv.configurar` vê o interruptor. Pensado para
 * o celular: o controle é grande e o cartão empilha em telas estreitas.
 */
export default function AgenteConferenciaCard() {
  const { can } = useAuth();
  const { toast } = useToast();
  const podeAlterar = can('conferencia_cv.configurar');

  const [config, setConfig] = useState<ConfigConferencia | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    lerConfigConferencia()
      .then((c) => !cancelado && setConfig(c))
      .catch((e: Error) => !cancelado && setErro(e.message))
      .finally(() => !cancelado && setCarregando(false));
    return () => {
      cancelado = true;
    };
  }, []);

  const alternar = async (ativo: boolean) => {
    setSalvando(true);
    try {
      await definirAgenteAtivo(ativo);
      setConfig(await lerConfigConferencia());
      toast({ title: ativo ? 'Conferência automática ligada.' : 'Conferência automática desligada.' });
    } catch (e) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível alterar',
        description: e instanceof Error ? e.message : 'Tente de novo.',
      });
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) {
    return (
      <Card>
        <CardContent className="flex justify-center p-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (erro) {
    return <p className="text-sm text-destructive">Não foi possível ler o estado da conferência automática: {erro}</p>;
  }

  const estado = estadoDoAgente(config ? config.ativo : null);

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 px-[18px] py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-bold">Conferência automática</h3>
          <p className="text-xs text-[#5b6b8a]">{estado.descricao}</p>
          <p className="text-[11.5px] text-[#5b6b8a]">
            O agente precisa estar aberto no computador para atender os pedidos.
            {config?.atualizado_em
              ? ` Última alteração em ${format(new Date(config.atualizado_em), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}.`
              : ''}
          </p>
        </div>

        {/* Quem não pode alterar vê só o estado. */}
        {podeAlterar && config ? (
          <label className="flex min-h-11 flex-none cursor-pointer items-center gap-2.5 self-start sm:self-center">
            <span className="text-[12.5px] font-bold">{estado.titulo}</span>
            <Switch
              checked={config.ativo}
              onCheckedChange={alternar}
              disabled={salvando}
              aria-label="Ligar ou desligar a conferência automática"
            />
          </label>
        ) : (
          <span className="flex-none self-start text-[12.5px] font-bold sm:self-center">{estado.titulo}</span>
        )}
      </CardContent>
    </Card>
  );
}
