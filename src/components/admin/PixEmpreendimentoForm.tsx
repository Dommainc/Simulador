import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { getUserFriendlyError } from '@/lib/errorHandler';
import { cnpjCompleto, formatarCnpj } from '@/lib/pix';

interface Props {
  empreendimento: {
    id: string;
    spe_nome: string | null;
    pix_cnpj: string | null;
    pix_banco: string | null;
  };
  onSalvo: () => void;
}

/**
 * Dados para pagamento por PIX do empreendimento (favorecido, CNPJ e banco), que
 * saem no card "Dados do Imóvel" do PDF da simulação.
 */
export function PixEmpreendimentoForm({ empreendimento, onSalvo }: Props) {
  const { toast } = useToast();
  const [favorecido, setFavorecido] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [banco, setBanco] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    setFavorecido(empreendimento.spe_nome ?? '');
    setCnpj(formatarCnpj(empreendimento.pix_cnpj ?? ''));
    setBanco(empreendimento.pix_banco ?? '');
  }, [empreendimento.id, empreendimento.spe_nome, empreendimento.pix_cnpj, empreendimento.pix_banco]);

  const salvar = async () => {
    if (cnpj && !cnpjCompleto(cnpj)) {
      toast({ title: 'CNPJ incompleto', description: 'A chave PIX precisa ter os 14 dígitos do CNPJ.', variant: 'destructive' });
      return;
    }
    if (cnpj && !favorecido.trim()) {
      toast({ title: 'Favorecido obrigatório', description: 'Informe a SPE que recebe o PIX.', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    try {
      const { error } = await supabase
        .from('empreendimentos')
        .update({
          spe_nome: favorecido.trim() || null,
          pix_cnpj: cnpj || null,
          pix_banco: banco.trim() || null,
        })
        .eq('id', empreendimento.id);
      if (error) throw error;
      toast({ title: 'Dados do PIX salvos' });
      onSalvo();
    } catch (error: any) {
      toast({ title: 'Erro ao salvar o PIX', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="px-4 py-3 border-b space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Dados para pagamento (PIX)</p>
          <p className="text-xs text-muted-foreground">Aparecem no PDF da simulação, no card Dados do Imóvel.</p>
        </div>
        <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={salvar} disabled={salvando}>
          {salvando ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
          Salvar PIX
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="space-y-1 sm:col-span-2">
          <Label className="text-xs">Favorecido (SPE)</Label>
          <Input value={favorecido} onChange={(e) => setFavorecido(e.target.value)} placeholder="Ex: SPE Liv Primavera" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Chave PIX (CNPJ)</Label>
          <Input
            value={cnpj}
            onChange={(e) => setCnpj(formatarCnpj(e.target.value))}
            placeholder="00.000.000/0000-00"
            inputMode="numeric"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Banco</Label>
          <Input value={banco} onChange={(e) => setBanco(e.target.value)} placeholder="Ex: Itaú" />
        </div>
      </div>
    </div>
  );
}
