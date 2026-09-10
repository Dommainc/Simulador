/**
 * Catálogo de permissões — espelho, no código, da tabela `permissoes`.
 *
 * As chaves são fixas e versionadas junto com o código que as enforce (ver
 * docs/superpowers/specs/2026-09-09-perfis-de-acesso-design.md). O teste
 * `permissoes.test.ts` confere que esta lista e as migrations não divergem.
 *
 * A interface usa estas funções para mostrar ou esconder. Quem concede ou nega
 * de fato é o RLS do banco, que pergunta a mesma coisa via has_permission().
 */

export const TODAS_PERMISSOES = [
  'simulacoes.criar_livre',
  'simulacoes.ver_do_time',
  'simulacoes.ver_todas',
  'simulacoes.gerenciar_todas',
  'simulacoes.aprovar',
  'simulacoes.excluir_de_terceiros',
  'mapa.ver',
  'mapa.gerenciar',
  'mapa.editar_valores',
  'mapa.exportar_pdf',
  'empreendimentos.gerenciar',
  'cca.gerenciar',
  'times.ver',
  'usuarios.gerenciar',
  'usuarios.atribuir_perfil',
  'perfis.gerenciar',
  'sincronizacao.executar',
  'sincronizacao.decidir_bloqueios',
] as const;

export type Permissao = (typeof TODAS_PERMISSOES)[number];

export type Pode = (permissao: Permissao) => boolean;

/**
 * Permissões que alcançam dado pessoal de cliente ou o controle de acesso.
 * Conceder qualquer uma delas passa por confirmação na tela; revogar não, que é
 * o lado seguro.
 */
export const PERMISSOES_SENSIVEIS: readonly Permissao[] = [
  'simulacoes.ver_todas',
  'simulacoes.gerenciar_todas',
  'simulacoes.aprovar',
  'usuarios.gerenciar',
  'usuarios.atribuir_perfil',
  'perfis.gerenciar',
  'sincronizacao.decidir_bloqueios',
];

/**
 * Permissões que dão acesso a alguma aba do painel administrativo. Ter qualquer
 * uma abre o painel, e cada aba aparece só para quem tem a sua.
 *
 * `times.ver` fica de fora de propósito: é a permissão do gerente para a tela
 * Meu Time, e o gerente não usa o painel.
 */
export const PERMISSOES_DO_PAINEL: readonly Permissao[] = [
  'usuarios.gerenciar',
  'usuarios.atribuir_perfil',
  'perfis.gerenciar',
  'simulacoes.ver_todas',
  'simulacoes.gerenciar_todas',
  'empreendimentos.gerenciar',
  'cca.gerenciar',
  'sincronizacao.executar',
];

export function podeAcessarPainel(pode: Pode): boolean {
  return PERMISSOES_DO_PAINEL.some((p) => pode(p));
}

export type EscopoSimulacoes = 'todas' | 'time' | 'proprias';

/** Alcance sobre as simulações, na mesma ordem de precedência que o RLS aplica. */
export function escopoDeSimulacoes(pode: Pode): EscopoSimulacoes {
  if (pode('simulacoes.ver_todas') || pode('simulacoes.gerenciar_todas')) return 'todas';
  if (pode('simulacoes.ver_do_time')) return 'time';
  return 'proprias';
}
