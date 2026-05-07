export function getUserFriendlyError(error: any): string {
  const message = error?.message || String(error);

  if (message.includes('duplicate') || message.includes('already exists') || message.includes('already registered')) {
    return 'Este registro já existe.';
  }
  if (message.includes('constraint') || message.includes('violates')) {
    return 'Operação inválida. Verifique os dados informados.';
  }
  if (message.includes('permission') || message.includes('unauthorized') || message.includes('denied')) {
    return 'Você não tem permissão para esta operação.';
  }
  if (message.includes('not found')) {
    return 'Registro não encontrado.';
  }

  if (import.meta.env.DEV) {
    console.error('[Error Details]', error);
  }

  return 'Ocorreu um erro. Por favor, tente novamente.';
}
