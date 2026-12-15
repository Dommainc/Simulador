/** Linhas das tabelas do módulo de comissões (mesmas colunas das migrations `*_comissoes_*.sql`). */
export type Json = string | number | boolean | null | { [k: string]: Json | undefined } | Json[];

export type LinhaOrdemServico = {
  id: string;
  numero: string;
  tipo: string;
  venda_chave: string;
  venda_cv_id: string | null;
  regra_id: string | null;
  status: string;
  pdf_salvo: boolean;
  pdf_path: string | null;
  snapshot: Json;
  motivo_cancelamento: string | null;
  criado_por: string | null;
  criado_em: string;
  cancelado_por: string | null;
  cancelado_em: string | null;
};

export type LinhaRegraTabela = {
  ativa: boolean;
  dia_pagamento: number | null;
  enviar_sienge: boolean;
  atualizado_em: string;
  canal: string;
  criado_em: string;
  domma_minimo_centavos: number | null;
  empreendimento_chave: string | null;
  id: string;
  nome: string;
  tipo: string;
  variante: string | null;
  vigencia_fim: string | null;
  vigencia_inicio: string;
};

export type LinhaRegraPapel = {
  base: string;
  beneficiario_id: string | null;
  id: string;
  ordem_antecipacao: number;
  papel: string;
  pct_antecipacao: number;
  percentual: number;
  regra_id: string;
  valor_fixo_centavos: number | null;
};
