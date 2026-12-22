import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import {
  PENDENCIAS,
  TIPOS_DE_VENDA,
  validarEscolhaTipo,
  type PendenciaVenda,
  type TipoVenda,
} from '@/lib/tiposDeVenda';
import type { DetalhePendencias } from '@/lib/termoVendaFutura';
import { PendenciasDetalhe, detalheDasMarcadas } from '@/components/wizard/PendenciasDetalhe';

interface Props {
  onConfirmar: (tipo: TipoVenda, pendencias: PendenciaVenda[], detalhe: DetalhePendencias) => void;
  onCancelar: () => void;
}

/**
 * Escolha do tipo de venda ao iniciar uma simulação (Nova simulação ou Mapa).
 * Não fecha por clique fora nem por Esc: a simulação só segue depois da escolha
 * ou volta para a tela anterior pelo Cancelar.
 */
export function EscolhaTipoVendaDialog({ onConfirmar, onCancelar }: Props) {
  const [tipo, setTipo] = useState<TipoVenda>('normal');
  const [pendencias, setPendencias] = useState<PendenciaVenda[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [detalhe, setDetalhe] = useState<DetalhePendencias>({});

  const alternarPendencia = (p: PendenciaVenda) => {
    setErro(null);
    setPendencias((atual) => (atual.includes(p) ? atual.filter((x) => x !== p) : [...atual, p]));
  };

  const continuar = () => {
    const problema = validarEscolhaTipo(tipo, pendencias);
    if (problema) {
      setErro(problema);
      return;
    }
    const marcadas = tipo === 'futura' ? pendencias : [];
    onConfirmar(tipo, marcadas, detalheDasMarcadas(marcadas, detalhe));
  };

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-xl rounded-lg [&>button]:hidden"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Tipo de venda</DialogTitle>
          <DialogDescription>Escolha como esta simulação será feita. Não dá para trocar depois.</DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Tipo de venda" className="grid gap-2.5">
          {TIPOS_DE_VENDA.map((t) => {
            const ativo = t.valor === tipo;
            return (
              <button
                key={t.valor}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => {
                  setTipo(t.valor);
                  setErro(null);
                }}
                className={`rounded-[12px] border px-4 py-3 text-left transition-colors ${
                  ativo ? 'border-[#2c4f9e] bg-[#eef2f9]' : 'border-[#e6ecf5] hover:bg-[#f3f6fb]'
                }`}
              >
                <div className="font-bold text-[#0d1b33]">{t.rotulo}</div>
                <div className="text-sm text-[#74849c]">{t.descricao}</div>
              </button>
            );
          })}
        </div>

        {tipo === 'futura' && (
          <fieldset className="rounded-[12px] bg-[#f3f6fb] px-4 py-3">
            <legend className="px-1 text-sm font-bold text-[#0d1b33]">Pendências do cliente</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {PENDENCIAS.map((p) => (
                <label key={p.valor} className="flex cursor-pointer items-center gap-2 text-sm text-[#0d1b33]">
                  <Checkbox checked={pendencias.includes(p.valor)} onCheckedChange={() => alternarPendencia(p.valor)} />
                  {p.rotulo}
                </label>
              ))}
            </div>
            {erro && (
              <p role="alert" className="mt-2 text-sm font-semibold text-[#b42323]">
                {erro}
              </p>
            )}
            <div className="mt-3">
              <PendenciasDetalhe pendencias={pendencias} detalhe={detalhe} onChange={setDetalhe} compacto />
            </div>
          </fieldset>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancelar}
            className="rounded-[10px] border border-[#e6ecf5] px-5 py-2.5 font-bold text-[#0d1b33] hover:bg-[#f3f6fb]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={continuar}
            className="rounded-[10px] bg-[#2c4f9e] px-5 py-2.5 font-bold text-white hover:bg-[#213f7f]"
          >
            Continuar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
