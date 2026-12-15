/**
 * Formato do resultado da conferência de documentos (tabela `conferencias_cv`, gravada pelo
 * agente agente-conferencia-cv). Usado pela aba do painel administrativo e pela simulação.
 */

export type Veredito = 'DIVERGENCIA' | 'INCOMPLETO' | 'REVISAR' | 'OK';

export type StatusAchado = 'OK' | 'ATENCAO' | 'DIVERGENTE' | 'NAO_VERIFICADO' | 'INFO';

export interface Achado {
  campo: string;
  status: StatusAchado;
  detalhe?: string;
  valor_cv?: string;
  valor_doc?: string;
}

export interface DocumentoConferido {
  arquivo: string;
  tipo_cv?: string;
  categoria?: string;
  achados: Achado[];
}

export interface Conferencia {
  id: string;
  idprecadastro: number;
  cliente_nome: string | null;
  situacao: string | null;
  veredito: Veredito;
  contagem: { DIVERGENTE?: number; ATENCAO?: number; NAO_VERIFICADO?: number };
  documentos: DocumentoConferido[];
  link: string | null;
  gerado_em: string;
}
