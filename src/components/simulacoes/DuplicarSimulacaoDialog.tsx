import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Loader2, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCVCRMLookup } from '@/hooks/useCVCRMLookup';
import { montarCopiaComPreCadastro, montarCopiaSemConsulta, type CopiaDuplicada } from '@/lib/duplicarSimulacao';

interface Props {
  /** Simulação a duplicar; null fecha a caixa. */
  simulacao: { cliente_nome: string | null; dados_completos: any } | null;
  onClose: () => void;
}

const MOTIVO: Record<string, string> = {
  not_found: 'Pré-cadastro não encontrado no CV CRM. Confira o número.',
  unauthorized: 'Este pré-cadastro pertence a outro corretor.',
  error: 'Não foi possível consultar o CV CRM agora. Verifique a conexão e tente de novo.',
};

/**
 * Duplicar: consulta o pré-cadastro da simulação no CV CRM e abre a cópia no
 * simulador com os dados atualizados. Com o número guardado, a consulta começa
 * sozinha; sem ele (simulação antiga), o usuário informa o número ou duplica sem
 * consultar.
 */
export function DuplicarSimulacaoDialog({ simulacao, onClose }: Props) {
  const navigate = useNavigate();
  const { lookupById, isLooking, status } = useCVCRMLookup();
  const [numero, setNumero] = useState('');
  const [preparando, setPreparando] = useState(false);
  const consultouSozinho = useRef(false);

  const abrirCopia = ({ dados, camposTravados }: CopiaDuplicada) => {
    onClose();
    navigate('/dashboard/nova-simulacao', {
      state: { loadSimulation: { ...dados, _camposTravados: camposTravados } },
    });
  };

  const consultar = async (id: string) => {
    if (!simulacao || !id.trim()) return;
    const resultado = await lookupById(id);
    if (!resultado) return;
    setPreparando(true);
    try {
      // A CCA chega pelo nome; o simulador guarda o id dela, como na busca da etapa Clientes.
      let ccaId: string | undefined;
      const ccaNome = resultado.intermediario.cca_company_name;
      if (ccaNome) {
        const { data } = await supabase.from('cca_companies').select('id').ilike('name', `%${ccaNome}%`).limit(1).maybeSingle();
        ccaId = data?.id;
      }
      abrirCopia(montarCopiaComPreCadastro(simulacao.dados_completos, resultado, id.trim(), ccaId));
    } finally {
      setPreparando(false);
    }
  };

  useEffect(() => {
    if (!simulacao) {
      consultouSozinho.current = false;
      return;
    }
    const guardado = String(simulacao.dados_completos?.precadastro_id ?? '').trim();
    setNumero(guardado);
    if (guardado && !consultouSozinho.current) {
      consultouSozinho.current = true;
      consultar(guardado);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulacao]);

  const ocupado = isLooking || preparando;
  const motivo = !ocupado ? MOTIVO[status] : undefined;
  const temGuardado = !!String(simulacao?.dados_completos?.precadastro_id ?? '').trim();

  return (
    <Dialog open={!!simulacao} onOpenChange={(aberto) => { if (!aberto && !ocupado) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Duplicar simulação</DialogTitle>
          <DialogDescription>
            {temGuardado
              ? 'A cópia abre no simulador com os dados atualizados do pré-cadastro. Confira e salve para criar a nova simulação.'
              : 'Esta simulação não tem o número do pré-cadastro guardado. Informe o número para atualizar os dados, ou duplique sem consultar.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="precadastro-duplicar">Número do pré-cadastro (CV CRM)</Label>
          <Input
            id="precadastro-duplicar"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !ocupado) consultar(numero); }}
            placeholder="Ex: 12345"
            disabled={ocupado}
          />
          {ocupado && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {preparando ? 'Preparando a cópia...' : 'Consultando o pré-cadastro no CV CRM...'}
            </p>
          )}
          {motivo && <p className="text-sm text-destructive">{motivo}</p>}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            disabled={ocupado}
            onClick={() => simulacao && abrirCopia(montarCopiaSemConsulta(simulacao.dados_completos, numero))}
          >
            <Copy className="h-4 w-4 mr-1" /> Duplicar sem consultar
          </Button>
          <Button disabled={ocupado || !numero.trim()} onClick={() => consultar(numero)}>
            <Search className="h-4 w-4 mr-1" /> Consultar e duplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
