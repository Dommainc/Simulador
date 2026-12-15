import {
  acabouDeCompletar,
  assinaturaEmAndamento,
  type AssinaturaSimulacao,
} from '@/lib/assinatura';

/**
 * Uma rodada de acompanhamento: consulta cada envelope em andamento e avisa quando
 * algum acabou de ficar completo (todos assinaram). Sem webhook (tudo é local), é por
 * esta consulta que o sistema descobre a conclusão.
 *
 * Função pura em relação ao React: recebe as funções que consultam e que avisam.
 * Falha em uma simulação não interrompe as demais.
 */
export async function acompanharAssinaturas(
  assinaturas: Record<string, AssinaturaSimulacao>,
  consultar: (simulacaoId: string) => Promise<AssinaturaSimulacao>,
  aoAtualizar: (simulacaoId: string, atual: AssinaturaSimulacao) => void,
  aoCompletar: (simulacaoId: string, atual: AssinaturaSimulacao) => void,
): Promise<void> {
  const emAndamento = Object.entries(assinaturas).filter(([, a]) => assinaturaEmAndamento(a));
  await Promise.all(
    emAndamento.map(async ([simulacaoId, anterior]) => {
      try {
        const atual = await consultar(simulacaoId);
        aoAtualizar(simulacaoId, atual);
        if (acabouDeCompletar(anterior, atual)) aoCompletar(simulacaoId, atual);
      } catch {
        // Falha de rede ou do DocuSign: tenta de novo na próxima rodada.
      }
    }),
  );
}

/** Intervalo entre as consultas automáticas no desenvolvimento, em milissegundos. */
export const INTERVALO_ACOMPANHAMENTO_MS = 30_000;

/**
 * Em produção cada consulta vai ao DocuSign pela função do Supabase, que tem limite de
 * chamadas. A consulta automática é espaçada; o botão "Atualizar status" continua na hora.
 */
export const INTERVALO_ACOMPANHAMENTO_PRODUCAO_MS = 5 * 60_000;
