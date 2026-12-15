/**
 * Recursos que ainda NÃO vão para produção. Só aparecem no computador de desenvolvimento
 * (`vite serve`); no build de produção ficam escondidos, mesmo que o usuário tenha a permissão
 * (as permissões e tabelas deles já existem no banco compartilhado).
 *
 * - Conferência de documentos: botão "Conferir documentos", aba do painel e interruptor do agente.
 * - Comissões: ligadas só no dev ou quando a variável VITE_COMISSOES_BANCO = "supabase"
 *   (mesma regra de src/lib/comissoes/banco.ts).
 * - Reserva no CV: src/lib/reservaCvConfig.ts (só dev).
 */
export const conferenciaDisponivel: boolean = !!import.meta.env.DEV;

export const comissoesLigadas: boolean =
  import.meta.env.VITE_COMISSOES_BANCO === 'supabase' || !!import.meta.env.DEV;
