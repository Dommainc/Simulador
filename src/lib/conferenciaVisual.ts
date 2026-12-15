import type { Achado, DocumentoConferido, StatusAchado, Veredito } from '@/lib/conferenciaTipos';

/**
 * Como a conferência é mostrada. A tela responde uma pergunta só: está correto? São três
 * respostas, porque o que o agente não confirmou não pode passar nem como certo nem como errado.
 * Usado pelo diálogo da simulação e pela aba do painel administrativo.
 */

export type Resultado = 'CORRETO' | 'INCORRETO' | 'CONFERIR';

export function resultadoDoVeredito(veredito: Veredito): Resultado {
  if (veredito === 'OK') return 'CORRETO';
  if (veredito === 'DIVERGENCIA') return 'INCORRETO';
  return 'CONFERIR';
}

/** A resposta no alto da conferência. */
export const TITULO_RESULTADO: Record<Resultado, string> = {
  CORRETO: 'Está correto',
  INCORRETO: 'Não está correto',
  CONFERIR: 'Falta conferir',
};

/** A resposta ao lado de cada documento e nas listas. */
export const ROTULO_RESULTADO: Record<Resultado, string> = {
  CORRETO: 'Correto',
  INCORRETO: 'Incorreto',
  CONFERIR: 'Conferir',
};

export interface CorResultado {
  texto: string;
  /** Fundo do selo e do círculo do ícone. */
  fundo: string;
  /** Fundo e borda, bem claros, do bloco da resposta. */
  suave: string;
  ponto: string;
}

export const COR_RESULTADO: Record<Resultado, CorResultado> = {
  CORRETO: { texto: 'text-[#0f6b43]', fundo: 'bg-[#e3f6ec]', suave: 'border-[#cdebdc] bg-[#f5fbf8]', ponto: 'bg-[#3f9d73]' },
  INCORRETO: { texto: 'text-[#9a1d13]', fundo: 'bg-[#fdeceb]', suave: 'border-[#f4d5d2] bg-[#fef7f6]', ponto: 'bg-[#d0453a]' },
  CONFERIR: { texto: 'text-[#7a4a06]', fundo: 'bg-[#fdf3d7]', suave: 'border-[#f3e3b2] bg-[#fefaee]', ponto: 'bg-[#e0a526]' },
};

/** O que fazer com um ponto quando não há valores para comparar nem explicação do agente. */
export const ORIENTACAO: Partial<Record<StatusAchado, string>> = {
  DIVERGENTE: 'Corrija o pré-cadastro ou peça o documento certo.',
  NAO_VERIFICADO: 'Confira à mão.',
  ATENCAO: 'Confira antes de seguir.',
};

/** Só estes estados pedem alguém, nesta ordem. */
const ORDEM_DOS_PONTOS: Partial<Record<StatusAchado, number>> = { DIVERGENTE: 0, NAO_VERIFICADO: 1, ATENCAO: 2 };
const ORDEM_DOS_RESULTADOS: Record<Resultado, number> = { INCORRETO: 0, CONFERIR: 1, CORRETO: 2 };

export interface DocumentoRespondido {
  titulo: string;
  arquivo: string;
  resultado: Resultado;
  /** O que está errado ou em dúvida, o errado primeiro. */
  pontos: Achado[];
}

export function conferirDocumento(documento: DocumentoConferido): DocumentoRespondido {
  const achados = documento.achados ?? [];
  const pontos = achados
    .filter((a) => ORDEM_DOS_PONTOS[a.status] !== undefined)
    .sort((a, b) => ORDEM_DOS_PONTOS[a.status]! - ORDEM_DOS_PONTOS[b.status]!);
  const confirmado = achados.some((a) => a.status === 'OK');

  let resultado: Resultado = 'CONFERIR';
  if (pontos.some((a) => a.status === 'DIVERGENTE')) resultado = 'INCORRETO';
  // Sem nada confirmado, a falta de problema não quer dizer que está certo.
  else if (pontos.length === 0 && confirmado) resultado = 'CORRETO';

  return { titulo: documento.tipo_cv || documento.arquivo, arquivo: documento.arquivo, resultado, pontos };
}

/** Os incorretos primeiro; entre iguais, mantém a ordem do agente. */
export function listarDocumentos(documentos: DocumentoConferido[] | null | undefined): DocumentoRespondido[] {
  return (documentos ?? [])
    .map(conferirDocumento)
    .sort((a, b) => ORDEM_DOS_RESULTADOS[a.resultado] - ORDEM_DOS_RESULTADOS[b.resultado]);
}
