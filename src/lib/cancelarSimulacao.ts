import type { Pode } from '@/lib/permissoes';

export function podeCancelarSimulacao(pode: Pode, status: string | null | undefined): boolean {
  return status === 'aprovada'
    && pode('simulacoes.gerenciar_todas')
    && pode('simulacoes.cancelar_aprovada');
}

export function validarMotivoCancelamento(motivo: string): string {
  const texto = motivo.trim();
  if (!texto) throw new Error('Informe o motivo do cancelamento.');
  if (texto.length > 500) throw new Error('O motivo deve ter no máximo 500 caracteres.');
  return texto;
}
