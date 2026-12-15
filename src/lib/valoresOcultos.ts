/**
 * Preferência do botão "Ocultar valores" do Início: fica guardada no navegador,
 * para continuar valendo depois de recarregar a página.
 */
export const CHAVE_VALORES_OCULTOS = 'simulador:valores-ocultos';

export function lerValoresOcultos(): boolean {
  try {
    return localStorage.getItem(CHAVE_VALORES_OCULTOS) === '1';
  } catch {
    return false; // armazenamento bloqueado: começa mostrando os valores
  }
}

export function salvarValoresOcultos(ocultos: boolean): void {
  try {
    localStorage.setItem(CHAVE_VALORES_OCULTOS, ocultos ? '1' : '0');
  } catch {
    /* sem espaço ou armazenamento bloqueado: a tela segue funcionando, só não lembra */
  }
}
