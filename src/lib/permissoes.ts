import { comissoesLigadas, conferenciaDisponivel } from '@/lib/recursos';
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
  'simulacoes.editar_aprovada',
  'simulacoes.cancelar_aprovada',
  'simulacoes.ver_historico',
  'simulacoes.ver_alteracoes',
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
  'reservas_cv.configurar',
  'reservas_cv.criar',
  'conferencia_cv.ver',
  // Pedir, a partir da simulação, a conferência dos documentos do pré-cadastro (gasta créditos da IA).
  'conferencia_cv.executar',
  // Ligar e desligar (pausar e retomar) a conferência automática. Só Administrador.
  'conferencia_cv.configurar',
  // Módulo de comissões (gestão e portal do corretor; ver src/lib/comissoes/permissoes.ts).
  'comissoes.lancar',
  'comissoes.enviar',
  'comissoes.configurar',
  'comissoes.ver_proprias',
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
  'simulacoes.editar_aprovada',
  'simulacoes.cancelar_aprovada',
  'simulacoes.ver_alteracoes',
  'simulacoes.aprovar',
  'usuarios.gerenciar',
  'usuarios.atribuir_perfil',
  'perfis.gerenciar',
  // Escreve no CV e no Sienge (pagamento) e edita dados bancários e Pix de beneficiários.
  'comissoes.enviar',
  'comissoes.configurar',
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
  'conferencia_cv.ver',
  // Aba Comissões: parâmetros do módulo (quem não configura só consulta).
  'comissoes.lancar',
  'comissoes.enviar',
  'comissoes.configurar',
];

/** Permissões do painel que só valem com o recurso ligado (ver src/lib/recursos.ts). */
function valeNoPainel(p: Permissao): boolean {
  if (p === 'conferencia_cv.ver') return conferenciaDisponivel;
  if (p.startsWith('comissoes.')) return comissoesLigadas;
  return true;
}

export function podeAcessarPainel(pode: Pode): boolean {
  return PERMISSOES_DO_PAINEL.some((p) => valeNoPainel(p) && pode(p));
}

export type EscopoSimulacoes = 'todas' | 'time' | 'proprias';

/** Alcance sobre as simulações, na mesma ordem de precedência que o RLS aplica. */
export function escopoDeSimulacoes(pode: Pode): EscopoSimulacoes {
  if (pode('simulacoes.ver_todas') || pode('simulacoes.gerenciar_todas')) return 'todas';
  if (pode('simulacoes.ver_do_time')) return 'time';
  return 'proprias';
}

/**
 * Ver o mapa de disponibilidade. Além da permissão de piso, qualquer permissão
 * que só faz sentido a partir da tela do mapa também abre a página — sem isto,
 * marcar "Gerenciar o mapa" e esquecer de marcar "Ver o mapa" deixaria a pessoa
 * com o poder e sem a porta para usá-lo.
 */
export function podeVerMapa(pode: Pode): boolean {
  return pode('mapa.ver') || pode('mapa.gerenciar') || pode('mapa.editar_valores') || pode('mapa.exportar_pdf');
}

/**
 * O que cada permissão já garante sozinha, então marcar a outra do lado dela no
 * mesmo perfil não muda nada — a matriz de perfis usa isto para avisar em vez de
 * deixar um checkbox redundante parecer independente.
 *
 * É uma relação sobre o RESULTADO do RLS (quem consegue ver ou fazer o quê), não
 * sobre a definição de uma permissão em termos da outra: `has_permission()`
 * continua perguntando por uma chave de cada vez.
 */
export const PERMISSOES_IMPLICITAS: Partial<Record<Permissao, readonly Permissao[]>> = {
  'simulacoes.gerenciar_todas': ['simulacoes.ver_todas', 'simulacoes.ver_do_time'],
  'simulacoes.ver_todas': ['simulacoes.ver_do_time'],
  'simulacoes.aprovar': ['simulacoes.ver_todas', 'simulacoes.ver_do_time'],
  'mapa.gerenciar': ['mapa.ver'],
  'mapa.editar_valores': ['mapa.ver'],
  'mapa.exportar_pdf': ['mapa.ver'],
};

/** Fecho transitivo de PERMISSOES_IMPLICITAS para as permissões concedidas. */
export function permissoesJaIncluidas(concedidas: ReadonlySet<Permissao>): Map<Permissao, Permissao> {
  const incluidaPor = new Map<Permissao, Permissao>();
  const visitar = (origem: Permissao, chave: Permissao) => {
    for (const implicita of PERMISSOES_IMPLICITAS[chave] ?? []) {
      if (!incluidaPor.has(implicita)) {
        incluidaPor.set(implicita, origem);
        visitar(origem, implicita);
      }
    }
  };
  for (const chave of concedidas) visitar(chave, chave);
  return incluidaPor;
}
