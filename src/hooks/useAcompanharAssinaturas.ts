import { useEffect, useRef } from 'react';
import type { AssinaturaSimulacao } from '@/lib/assinatura';
import { assinaturaEmAndamento } from '@/lib/assinatura';
import { atualizarAssinatura, assinaturaDisponivel } from '@/lib/assinaturaApi';
import { acompanharAssinaturas, INTERVALO_ACOMPANHAMENTO_MS } from '@/lib/acompanharAssinaturas';

interface Opcoes {
  assinaturas: Record<string, AssinaturaSimulacao>;
  aoAtualizar: (simulacaoId: string, atual: AssinaturaSimulacao) => void;
  /** Chamado uma única vez por envelope, quando todos assinaram. */
  aoCompletar?: (simulacaoId: string, atual: AssinaturaSimulacao) => void;
  intervaloMs?: number;
}

/**
 * Consulta sozinho, a cada 30 segundos, os envelopes em andamento enquanto a tela está
 * aberta. Só funciona em desenvolvimento (a assinatura ainda é local).
 */
export function useAcompanharAssinaturas({ assinaturas, aoAtualizar, aoCompletar, intervaloMs = INTERVALO_ACOMPANHAMENTO_MS }: Opcoes) {
  // Sempre os valores mais novos, sem reiniciar o relógio a cada atualização.
  const ultimo = useRef({ assinaturas, aoAtualizar, aoCompletar });
  ultimo.current = { assinaturas, aoAtualizar, aoCompletar };

  const temAndamento = Object.values(assinaturas).some(assinaturaEmAndamento);

  useEffect(() => {
    if (!assinaturaDisponivel || !temAndamento) return;
    const rodar = () =>
      void acompanharAssinaturas(
        ultimo.current.assinaturas,
        atualizarAssinatura,
        (id, a) => ultimo.current.aoAtualizar(id, a),
        (id, a) => ultimo.current.aoCompletar?.(id, a),
      );
    const relogio = setInterval(rodar, intervaloMs);
    return () => clearInterval(relogio);
  }, [temAndamento, intervaloMs]);
}
