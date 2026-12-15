import { useEffect, useRef } from 'react';
import type { AssinaturaSimulacao } from '@/lib/assinatura';
import { assinaturaEmAndamento } from '@/lib/assinatura';
import { atualizarAssinatura, assinaturaDisponivel } from '@/lib/assinaturaApi';
import {
  acompanharAssinaturas,
  INTERVALO_ACOMPANHAMENTO_MS,
  INTERVALO_ACOMPANHAMENTO_PRODUCAO_MS,
} from '@/lib/acompanharAssinaturas';

interface Opcoes {
  assinaturas: Record<string, AssinaturaSimulacao>;
  aoAtualizar: (simulacaoId: string, atual: AssinaturaSimulacao) => void;
  /** Chamado uma única vez por envelope, quando todos assinaram. */
  aoCompletar?: (simulacaoId: string, atual: AssinaturaSimulacao) => void;
  intervaloMs?: number;
}

/**
 * Consulta sozinho os envelopes em andamento enquanto a tela está aberta: a cada 30 segundos
 * no desenvolvimento e a cada 5 minutos em produção (cada consulta vai ao DocuSign).
 */
export function useAcompanharAssinaturas({
  assinaturas,
  aoAtualizar,
  aoCompletar,
  intervaloMs = import.meta.env.DEV ? INTERVALO_ACOMPANHAMENTO_MS : INTERVALO_ACOMPANHAMENTO_PRODUCAO_MS,
}: Opcoes) {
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
