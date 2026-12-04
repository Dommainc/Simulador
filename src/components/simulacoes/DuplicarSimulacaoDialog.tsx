import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCVCRMLookup } from '@/hooks/useCVCRMLookup';
import { montarCopiaComPreCadastro, montarCopiaSemConsulta } from '@/lib/duplicarSimulacao';
import { cpfTitular, recuperarVinculoPreCadastro, type DadosVinculoPreCadastro } from '@/lib/vinculoPreCadastro';

interface Props {
  simulacao: { cliente_nome: string | null; dados_completos: any } | null;
  onClose: () => void;
}

export function DuplicarSimulacaoDialog({ simulacao, onClose }: Props) {
  const navigate = useNavigate();
  const { lookupById } = useCVCRMLookup();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const consultarRef = useRef(lookupById);
  consultarRef.current = lookupById;
  const fecharRef = useRef(onClose);
  fecharRef.current = onClose;

  useEffect(() => {
    if (!simulacao) return;
    let cancelado = false;
    setOcupado(true);
    setErro(null);
    async function duplicar() {
      try {
        const original = simulacao!.dados_completos as DadosVinculoPreCadastro | null;
        if (!original) throw new Error('Esta simulação não possui dados completos para duplicação.');
        let id = recuperarVinculoPreCadastro(original, []);
        if (!id) {
          const cpf = cpfTitular(original);
          if (cpf.length === 11) {
            const formatado = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
            // Respeita o RLS: considera apenas simulações visíveis para o usuário.
            const respostas = await Promise.all([cpf, formatado].map((documento) =>
              supabase.from('simulacoes').select('dados_completos')
                .contains('dados_completos', { clients: [{ cpf: documento }] }).limit(1001)));
            if (cancelado) return;
            if (respostas.some((resposta) => resposta.error || (resposta.data?.length ?? 0) >= 1001)) {
              throw new Error('Não foi possível recuperar o vínculo do pré-cadastro com segurança. Tente novamente.');
            }
            const candidatos = respostas.flatMap((resposta) => resposta.data ?? [])
              .map((registro) => registro.dados_completos as DadosVinculoPreCadastro).filter(Boolean);
            id = recuperarVinculoPreCadastro(original, candidatos);
          }
        }
        if (!id) {
          // Sem pré-cadastro vinculado: copia os dados como estão. O corretor vincula o ID depois, no resumo.
          if (cancelado) return;
          const { dados } = montarCopiaSemConsulta(original);
          fecharRef.current();
          navigate('/dashboard/nova-simulacao', {
            state: { loadSimulation: { ...dados, _camposTravados: [] } },
          });
          return;
        }
        if (cancelado) return;
        const resultado = await consultarRef.current(id);
        if (cancelado) return;
        if (!resultado) throw new Error('Não foi possível atualizar o pré-cadastro no CV CRM. Verifique seu acesso e tente novamente.');
        const cpfOriginal = cpfTitular(original);
        const cpfAtual = String(resultado.clientePrincipal.cpf ?? '').replace(/\D/g, '');
        if (cpfOriginal && cpfAtual !== cpfOriginal) throw new Error('O titular do pré-cadastro não corresponde ao cliente da simulação. Confira o vínculo na original.');
        let ccaId: string | undefined;
        const ccaNome = resultado.intermediario.cca_company_name;
        if (ccaNome) {
          const { data, error } = await supabase.from('cca_companies').select('id').ilike('name', `%${ccaNome}%`).limit(1).maybeSingle();
          if (error) throw new Error('Não foi possível consultar a CCA para preparar a cópia. Tente novamente.');
          ccaId = data?.id;
        }
        if (cancelado) return;
        const { dados, camposTravados } = montarCopiaComPreCadastro(original, resultado, id, ccaId);
        fecharRef.current();
        navigate('/dashboard/nova-simulacao', {
          state: { loadSimulation: { ...dados, _camposTravados: camposTravados } },
        });
      } catch (error) {
        if (!cancelado) setErro(error instanceof Error ? error.message : 'Não foi possível consultar o CV CRM.');
      } finally {
        if (!cancelado) setOcupado(false);
      }
    }
    void duplicar();
    return () => { cancelado = true; };
  }, [simulacao, tentativa, navigate]);

  return (
    <Dialog open={!!simulacao} onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Duplicar simulação</DialogTitle>
          <DialogDescription>A cópia será aberta com os dados atualizados do pré-cadastro. Confira e salve como uma nova simulação.</DialogDescription>
        </DialogHeader>
        {ocupado ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Atualizando os dados no CV CRM...
          </p>
        ) : erro ? <p role="alert" className="text-sm text-destructive">{erro}</p> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          {!ocupado && erro && <Button onClick={() => setTentativa((valor) => valor + 1)}><RefreshCw className="mr-1 h-4 w-4" /> Tentar novamente</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
