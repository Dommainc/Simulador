/** Tamanho mínimo da nova senha escolhida em Meu perfil. */
export const SENHA_MINIMA = 8;

export interface CamposTrocaSenha {
  atual: string;
  nova: string;
  confirmacao: string;
}

/** Primeiro problema dos campos, ou null quando dá para tentar trocar. */
export function validarTrocaSenha({ atual, nova, confirmacao }: CamposTrocaSenha): string | null {
  if (!atual) return 'Informe a senha atual.';
  if (!nova) return 'Informe a nova senha.';
  if (nova.length < SENHA_MINIMA) return `A nova senha deve ter pelo menos ${SENHA_MINIMA} caracteres.`;
  if (nova === atual) return 'A nova senha deve ser diferente da atual.';
  if (nova !== confirmacao) return 'A confirmação não é igual à nova senha.';
  return null;
}

/** Mensagens do Supabase Auth em português. */
export function traduzirErroSenha(mensagem: string | undefined): string {
  const m = (mensagem ?? '').toLowerCase();
  if (m.includes('should be different')) return 'A nova senha deve ser diferente da atual.';
  if (m.includes('weak') || m.includes('at least')) return 'A nova senha é fraca. Use letras, números e pelo menos 8 caracteres.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  return 'Não foi possível alterar a senha. Tente novamente.';
}
