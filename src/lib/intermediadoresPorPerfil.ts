import type { EscopoSimulacoes } from '@/lib/permissoes';
import type { Intermediary } from '@/types/proposal';

export interface Eu {
  id: string;
  nome: string;
}

export interface TravaPorPerfil {
  /** Campos a gravar no intermediário; vazio quando nada muda. */
  mudancas: Partial<Intermediary>;
  travarCorretor: boolean;
  travarGerente: boolean;
}

/**
 * O campo do próprio papel vem com o nome de quem usa e fica travado:
 * o corretor é sempre ele mesmo (só edita as próprias simulações) e o gerente
 * é sempre ele mesmo (só edita as do time). Quem vê todas escolhe livremente.
 * O que veio do pré-cadastro do CV (travado pelo CV) tem prioridade.
 */
export function intermediadoresPorPerfil(args: {
  escopo: EscopoSimulacoes;
  eu: Eu | null;
  intermediario: Intermediary;
  travadoPeloCv: { corretor: boolean; gerente: boolean };
}): TravaPorPerfil {
  const { escopo, eu, intermediario, travadoPeloCv } = args;
  const nome = eu?.nome?.trim();
  const sem: TravaPorPerfil = { mudancas: {}, travarCorretor: false, travarGerente: false };
  if (!eu || !nome) return sem;

  if (escopo === 'proprias') {
    if (travadoPeloCv.corretor) return sem;
    const mudancas: Partial<Intermediary> =
      intermediario.corretor_name === nome && intermediario.corretor_user_id === eu.id
        ? {}
        : { corretor_name: nome, corretor_user_id: eu.id };
    return { mudancas, travarCorretor: true, travarGerente: false };
  }

  if (escopo === 'time') {
    if (travadoPeloCv.gerente) return sem;
    const mudancas: Partial<Intermediary> = intermediario.manager_name === nome ? {} : { manager_name: nome };
    return { mudancas, travarCorretor: false, travarGerente: true };
  }

  return sem;
}
