/**
 * Quem pode o quê no módulo de comissões. Puro (sem React), usado pela tela e pelo servidor local.
 *
 * As quatro permissões (`comissoes.*`) só existem no banco depois da migration
 * `20261201_comissoes_permissoes.sql`. Enquanto ela não for aplicada, o ambiente local usa um piso com
 * permissões que já existem — no mesmo espírito de `podeConfigurarReservaCv` —, senão ninguém enxergaria o módulo:
 *  - lançar e enviar: `conferencia_cv.ver` (perfil Backoffice) ou `empreendimentos.gerenciar` (Administrador);
 *  - configurar: `empreendimentos.gerenciar`;
 *  - portal do corretor: ter o id do corretor no CV no perfil (`profiles.cvcrm_corretor_id`).
 */
export type AcessoComissoes = {
  lancar: boolean;
  enviar: boolean;
  configurar: boolean;
  verProprias: boolean;
};

export function acessoComissoes(pode: (chave: string) => boolean, opcoes: { pisoLocal: boolean; temCorretorCv: boolean }): AcessoComissoes {
  const piso = opcoes.pisoLocal;
  const backoffice = piso && (pode('conferencia_cv.ver') || pode('empreendimentos.gerenciar'));
  const admin = piso && pode('empreendimentos.gerenciar');
  return {
    lancar: pode('comissoes.lancar') || backoffice,
    enviar: pode('comissoes.enviar') || backoffice,
    configurar: pode('comissoes.configurar') || admin,
    // Com a permissão, a página abre mesmo sem vínculo (e explica o que falta). No piso local, abre para quem vende
    // (corretor: cria simulações) ou acompanha um time (gerente: times.ver), vinculado ou não — sem vínculo, a página
    // mostra o aviso em vez de sumir do menu.
    verProprias: pode('comissoes.ver_proprias') || (piso && (opcoes.temCorretorCv || pode('simulacoes.criar_livre') || pode('times.ver'))),
  };
}

export const podeGerirComissoes = (a: AcessoComissoes) => a.lancar || a.enviar || a.configurar;
