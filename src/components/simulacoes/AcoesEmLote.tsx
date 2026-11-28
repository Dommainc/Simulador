import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { patchAprovar, patchRejeitar } from '@/lib/simulacaoStatus';
import { validarMotivoCancelamento } from '@/lib/cancelarSimulacao';
import { planejarLote, resumirLote, type AcaoLote, type PlanoLote, type SimulacaoLote } from '@/lib/acoesEmLote';

interface SimulacaoSelecionada extends SimulacaoLote {
  cliente_nome: string;
}

interface Props<T extends SimulacaoSelecionada> {
  selecionadas: T[];
  onLimpar: () => void;
  onExportar: (lista: T[]) => void;
  /** Depois de aplicar: recarrega a lista e limpa a seleção. */
  onConcluido: () => void;
}

const TITULO: Record<AcaoLote, string> = {
  aprovar: 'Aprovar simulações',
  reprovar: 'Reprovar simulações',
  cancelar: 'Cancelar simulações aprovadas',
  excluir: 'Excluir simulações',
};

interface Resultado {
  acao: AcaoLote;
  feitas: number;
  ignoradas: { cliente: string; motivo: string }[];
  falhas: { cliente: string; motivo: string }[];
}

/**
 * Barra de ações para várias simulações ao mesmo tempo (só ADM) e as caixas de
 * confirmação, motivo e resultado.
 */
export function AcoesEmLote<T extends SimulacaoSelecionada>({ selecionadas, onLimpar, onExportar, onConcluido }: Props<T>) {
  const { user, can, podeAprovar } = useAuth();
  const [acao, setAcao] = useState<AcaoLote | null>(null);
  const [motivo, setMotivo] = useState('');
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);
  const [executando, setExecutando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const permissoes = {
    usuarioId: user?.id ?? '',
    podeAprovar,
    podeCancelarAprovada: can('simulacoes.gerenciar_todas') && can('simulacoes.cancelar_aprovada'),
    podeExcluirDeTerceiros: can('simulacoes.excluir_de_terceiros'),
  };
  const plano: PlanoLote<T> | null = acao ? planejarLote(acao, selecionadas, permissoes) : null;
  const pedeMotivo = acao === 'reprovar' || acao === 'cancelar';

  const abrir = (a: AcaoLote) => {
    setAcao(a);
    setMotivo('');
    setErroMotivo(null);
  };

  const aplicarUma = async (a: AcaoLote, s: T, texto: string): Promise<void> => {
    if (a === 'aprovar') {
      const { error } = await supabase.from('simulacoes').update(patchAprovar(user!.id)).eq('id', s.id).eq('status', 'aguardando_aprovacao');
      if (error) throw error;
    } else if (a === 'reprovar') {
      const { error } = await supabase.from('simulacoes').update(patchRejeitar(texto)).eq('id', s.id).eq('status', 'aguardando_aprovacao');
      if (error) throw error;
    } else if (a === 'cancelar') {
      const { data, error } = await supabase.from('simulacoes')
        .update({ status: 'cancelada', motivo_cancelamento: texto })
        .eq('id', s.id).eq('status', 'aprovada')
        .select('id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('mudou de status ou está sem acesso');
    } else {
      const { error } = await supabase.from('simulacoes').delete().eq('id', s.id);
      if (error) throw error;
    }
  };

  const confirmar = async () => {
    if (!acao || !plano || !user) return;
    let texto = '';
    if (acao === 'reprovar') {
      texto = motivo.trim();
      if (!texto) { setErroMotivo('Informe o motivo da reprovação.'); return; }
    } else if (acao === 'cancelar') {
      try { texto = validarMotivoCancelamento(motivo); } catch (e) { setErroMotivo((e as Error).message); return; }
    }

    setExecutando(true);
    setProgresso(0);
    const falhas: Resultado['falhas'] = [];
    let feitas = 0;
    for (const s of plano.aplicar) {
      try {
        await aplicarUma(acao, s, texto);
        feitas++;
      } catch (e) {
        falhas.push({ cliente: s.cliente_nome, motivo: (e as { message?: string })?.message || 'erro ao gravar' });
      }
      setProgresso((p) => p + 1);
    }
    setExecutando(false);
    setResultado({
      acao,
      feitas,
      ignoradas: plano.ignoradas.map((i) => ({ cliente: i.simulacao.cliente_nome, motivo: i.motivo })),
      falhas,
    });
    setAcao(null);
    onConcluido();
  };

  const botoes: { a: AcaoLote; rotulo: string; visivel: boolean; perigo?: boolean }[] = [
    { a: 'aprovar', rotulo: 'Aprovar', visivel: podeAprovar },
    { a: 'reprovar', rotulo: 'Reprovar', visivel: podeAprovar, perigo: true },
    { a: 'cancelar', rotulo: 'Cancelar', visivel: permissoes.podeCancelarAprovada, perigo: true },
    { a: 'excluir', rotulo: 'Excluir', visivel: true, perigo: true },
  ];

  return (
    <>
      {selecionadas.length > 0 && (
        <div className="sticky top-0 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-[14px] bg-[#0d1b33] px-4 py-3 text-white shadow-[0_12px_30px_-12px_rgba(6,22,44,.5)]">
          <b className="mr-2">
            {selecionadas.length} {selecionadas.length === 1 ? 'selecionada' : 'selecionadas'}
          </b>
          {botoes.filter((b) => b.visivel).map((b) => (
            <button
              key={b.a}
              type="button"
              onClick={() => abrir(b.a)}
              className={`rounded-[10px] px-4 py-2 text-sm font-bold ${
                b.perigo ? 'bg-[#2a3a58] text-[#ffb4b4] hover:bg-[#33466a]' : 'bg-[#2c4f9e] hover:bg-[#213f7f]'
              }`}
            >
              {b.rotulo}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onExportar(selecionadas)}
            className="rounded-[10px] bg-[#2a3a58] px-4 py-2 text-sm font-bold hover:bg-[#33466a]"
          >
            Exportar
          </button>
          <div className="flex-1" />
          <button type="button" onClick={onLimpar} className="rounded-[10px] px-3 py-2 text-sm font-bold text-[#a9b4c9] hover:text-white">
            Limpar seleção
          </button>
        </div>
      )}

      <Dialog open={!!acao} onOpenChange={(aberto) => { if (!aberto && !executando) setAcao(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-lg">
          {acao && plano && (
            <>
              <DialogHeader>
                <DialogTitle>{TITULO[acao]}</DialogTitle>
                <DialogDescription>
                  {plano.aplicar.length === 0
                    ? 'Nenhuma das simulações selecionadas pode receber esta ação.'
                    : `${plano.aplicar.length} de ${selecionadas.length} ${selecionadas.length === 1 ? 'simulação' : 'simulações'} ${plano.aplicar.length === 1 ? 'será alterada' : 'serão alteradas'}.`}
                  {acao === 'excluir' && plano.aplicar.length > 0 && ' A exclusão não pode ser desfeita.'}
                </DialogDescription>
              </DialogHeader>

              {plano.ignoradas.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded-lg bg-[#f3f6fb] px-3 py-2 text-sm text-[#44546e]">
                  <div className="mb-1 font-bold text-[#0d1b33]">Ficam de fora ({plano.ignoradas.length})</div>
                  {plano.ignoradas.map((i) => (
                    <div key={i.simulacao.id} className="truncate">{i.simulacao.cliente_nome}: {i.motivo}</div>
                  ))}
                </div>
              )}

              {pedeMotivo && plano.aplicar.length > 0 && (
                <div className="space-y-1">
                  <label htmlFor="motivo-lote" className="text-sm font-bold text-[#0d1b33]">
                    Motivo {acao === 'reprovar' ? 'da reprovação' : 'do cancelamento'} (vale para todas)
                  </label>
                  <Textarea
                    id="motivo-lote"
                    value={motivo}
                    onChange={(e) => { setMotivo(e.target.value); setErroMotivo(null); }}
                    rows={3}
                    disabled={executando}
                  />
                  {erroMotivo && <p className="text-sm text-destructive">{erroMotivo}</p>}
                </div>
              )}

              <DialogFooter className="gap-2">
                <button
                  type="button"
                  onClick={() => setAcao(null)}
                  disabled={executando}
                  className="rounded-[10px] border border-[#e6ecf5] px-5 py-2.5 font-bold text-[#0d1b33] hover:bg-[#f3f6fb] disabled:opacity-40"
                >
                  Voltar
                </button>
                {plano.aplicar.length > 0 && (
                  <button
                    type="button"
                    onClick={confirmar}
                    disabled={executando}
                    className={`flex items-center gap-2 rounded-[10px] px-5 py-2.5 font-bold text-white disabled:opacity-60 ${
                      acao === 'aprovar' ? 'bg-[#2c4f9e] hover:bg-[#213f7f]' : 'bg-[#d93b3b] hover:bg-[#c02f2f]'
                    }`}
                  >
                    {executando && <Loader2 className="h-4 w-4 animate-spin" />}
                    {executando ? `${progresso} de ${plano.aplicar.length}` : `Confirmar (${plano.aplicar.length})`}
                  </button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!resultado} onOpenChange={(aberto) => { if (!aberto) setResultado(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-md rounded-lg">
          {resultado && (
            <>
              <DialogHeader>
                <DialogTitle>Ação em lote concluída</DialogTitle>
                <DialogDescription>
                  {resumirLote(resultado.acao, resultado.feitas, resultado.ignoradas.length, resultado.falhas.length)}
                </DialogDescription>
              </DialogHeader>
              {resultado.falhas.length + resultado.ignoradas.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-lg bg-[#f3f6fb] px-3 py-2 text-sm text-[#44546e]">
                  {resultado.falhas.map((f, i) => (
                    <div key={`f${i}`}><b className="text-[#b42323]">Falhou</b> · {f.cliente}: {f.motivo}</div>
                  ))}
                  {resultado.ignoradas.map((f, i) => (
                    <div key={`i${i}`}><b>Ignorada</b> · {f.cliente}: {f.motivo}</div>
                  ))}
                </div>
              )}
              <DialogFooter>
                <button
                  type="button"
                  onClick={() => setResultado(null)}
                  className="rounded-[10px] bg-[#2c4f9e] px-5 py-2.5 font-bold text-white hover:bg-[#213f7f]"
                >
                  Fechar
                </button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
