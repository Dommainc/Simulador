import type { Pode } from '@/lib/permissoes';
import { conferenciaDisponivel } from '@/lib/recursos';

/**
 * Organização do painel administrativo: áreas com cor própria, os itens de cada uma e, em alguns itens, partes
 * (alternadas por pílulas dentro da tela). Cada item e cada parte aparece só para quem tem a permissão; o que cada
 * tela lê e grava continua barrado pelo RLS para quem não tem.
 */

export type AreaId = 'inicio' | 'pessoas' | 'vendas' | 'cadastros' | 'integracoes' | 'comissoes';

export interface Area {
  id: AreaId;
  nome: string;
  descricao: string;
  /** Cor cheia (chip do item ativo, botões) e o texto sobre ela. */
  forte: string;
  forteTexto: string;
  /** Tom claro (fundo do item ativo, pílulas) e o texto sobre ele. */
  claro: string;
  claroTexto: string;
}

export const AREAS: readonly Area[] = [
  { id: 'inicio', nome: 'Início', descricao: '', forte: '#14223d', forteTexto: '#ffffff', claro: '#e9edf5', claroTexto: '#14223d' },
  { id: 'pessoas', nome: 'Pessoas e acesso', descricao: 'Quem entra no sistema e o que cada perfil pode fazer.', forte: '#6d3fe0', forteTexto: '#ffffff', claro: '#efe9ff', claroTexto: '#3d1a9e' },
  { id: 'vendas', nome: 'Vendas', descricao: 'Simulações, conferência de documentos e reservas.', forte: '#ff8a1f', forteTexto: '#2b1300', claro: '#fff0e0', claroTexto: '#7a3600' },
  { id: 'cadastros', nome: 'Cadastros', descricao: 'Empreendimentos, prazos de obra e empresas correspondentes.', forte: '#0fa968', forteTexto: '#ffffff', claro: '#dcf7ea', claroTexto: '#085a37' },
  { id: 'integracoes', nome: 'Integrações', descricao: 'Conexão com o CV CRM e o Sienge: sincronização e envio de comissões.', forte: '#1f5fe0', forteTexto: '#ffffff', claro: '#e3ecff', claroTexto: '#14378a' },
  { id: 'comissoes', nome: 'Comissões', descricao: 'Regras de cálculo, quem recebe e quem paga cada canal.', forte: '#d0216c', forteTexto: '#ffffff', claro: '#fde7f0', claroTexto: '#7d1140' },
];

/** O que decide a visibilidade além das permissões do perfil. */
export interface ContextoPainel {
  pode: Pode;
  /** Módulo de comissões disponível e com alguma permissão de gestão. */
  gereComissoes: boolean;
  /** Configuração da reserva no CV disponível e permitida. */
  configuraReserva: boolean;
}

export interface Parte {
  id: string;
  rotulo: string;
  visivel: (c: ContextoPainel) => boolean;
}

export interface ItemPainel {
  id: string;
  rotulo: string;
  /** Duas letras no chip do menu. */
  sigla: string;
  area: AreaId;
  /** Itens com partes aparecem quando ao menos uma parte é visível. */
  visivel?: (c: ContextoPainel) => boolean;
  partes?: Parte[];
}

const gerenciaUsuarios = (c: ContextoPainel) => c.pode('usuarios.gerenciar') || c.pode('usuarios.atribuir_perfil');

export const ITENS: readonly ItemPainel[] = [
  { id: 'geral', rotulo: 'Visão geral', sigla: 'VG', area: 'inicio', visivel: () => true },

  { id: 'usuarios', rotulo: 'Usuários', sigla: 'Us', area: 'pessoas', partes: [
    { id: 'todos', rotulo: 'Todos os usuários', visivel: gerenciaUsuarios },
    // Criar, bloquear e excluir corretor passa pela mesma função que usuários.
    { id: 'corretores', rotulo: 'Corretores', visivel: (c) => c.pode('usuarios.gerenciar') },
  ] },
  { id: 'perfis', rotulo: 'Perfis e permissões', sigla: 'Pf', area: 'pessoas', visivel: (c) => c.pode('perfis.gerenciar') },
  // A composição dos times vem do cadastro de corretores do CVCRM, que a edge function só entrega a quem sincroniza.
  { id: 'times', rotulo: 'Times', sigla: 'Ti', area: 'pessoas', visivel: (c) => c.pode('times.ver') && c.pode('sincronizacao.executar') },

  { id: 'simulacoes', rotulo: 'Simulações', sigla: 'Si', area: 'vendas', visivel: (c) => c.pode('simulacoes.ver_todas') || c.pode('simulacoes.gerenciar_todas') },
  { id: 'conferencia', rotulo: 'Conferência de documentos', sigla: 'Cd', area: 'vendas', visivel: (c) => conferenciaDisponivel && c.pode('conferencia_cv.ver') },
  { id: 'reservas', rotulo: 'Reservas', sigla: 'Rs', area: 'vendas', visivel: (c) => c.configuraReserva },
  // Meta mensal por gerente: lança quem gerencia todas; a diretoria (ver_todas) acompanha.
  { id: 'metas', rotulo: 'Metas', sigla: 'Mt', area: 'vendas', visivel: (c) => c.pode('simulacoes.gerenciar_todas') || c.pode('simulacoes.ver_todas') },

  { id: 'empreendimentos', rotulo: 'Empreendimentos', sigla: 'Em', area: 'cadastros', visivel: (c) => c.pode('empreendimentos.gerenciar') },
  { id: 'cca', rotulo: 'CCA', sigla: 'CC', area: 'cadastros', visivel: (c) => c.pode('cca.gerenciar') },

  { id: 'cv', rotulo: 'CV CRM', sigla: 'CV', area: 'integracoes', partes: [
    { id: 'sincronizacao', rotulo: 'Sincronização', visivel: (c) => c.pode('sincronizacao.executar') },
    { id: 'comissoes', rotulo: 'Envio de comissões', visivel: (c) => c.gereComissoes },
  ] },
  { id: 'sienge', rotulo: 'Sienge', sigla: 'Sg', area: 'integracoes', visivel: (c) => c.gereComissoes },

  { id: 'regras', rotulo: 'Regras de cálculo', sigla: 'Rg', area: 'comissoes', visivel: (c) => c.gereComissoes },
  { id: 'beneficiarios', rotulo: 'Beneficiários', sigla: 'Be', area: 'comissoes', visivel: (c) => c.gereComissoes },
  { id: 'empresas', rotulo: 'Empresas e centros de custo', sigla: 'Ec', area: 'comissoes', visivel: (c) => c.gereComissoes },
  { id: 'fixos', rotulo: 'Valores fixos', sigla: 'Vf', area: 'comissoes', visivel: (c) => c.gereComissoes },
];

export interface ItemVisivel extends Omit<ItemPainel, 'partes' | 'visivel'> {
  partes: Omit<Parte, 'visivel'>[];
}

export interface GrupoVisivel {
  area: Area;
  itens: ItemVisivel[];
}

/** Itens que o usuário vê, com só as partes visíveis. */
export function itensVisiveis(c: ContextoPainel): ItemVisivel[] {
  const saida: ItemVisivel[] = [];
  for (const item of ITENS) {
    const partes = (item.partes ?? []).filter((p) => p.visivel(c)).map(({ id, rotulo }) => ({ id, rotulo }));
    const ve = item.partes ? partes.length > 0 : !!item.visivel?.(c);
    if (ve) saida.push({ id: item.id, rotulo: item.rotulo, sigla: item.sigla, area: item.area, partes });
  }
  return saida;
}

/** Itens agrupados por área, na ordem das áreas; áreas sem item visível somem. */
export function agruparPorArea(itens: ItemVisivel[]): GrupoVisivel[] {
  return AREAS.map((area) => ({ area, itens: itens.filter((i) => i.area === area.id) })).filter((g) => g.itens.length > 0);
}

export function areaDe(id: AreaId): Area {
  return AREAS.find((a) => a.id === id) ?? AREAS[0];
}

/** Abas do painel antigo (?aba=, e ?sub= da aba Comissões) → item e parte novos. Links salvos continuam abrindo. */
const ABAS_ANTIGAS: Record<string, { item: string; parte?: string }> = {
  usuarios: { item: 'usuarios', parte: 'todos' },
  corretores: { item: 'usuarios', parte: 'corretores' },
  sincronizacao: { item: 'cv', parte: 'sincronizacao' },
  'conferencia-cv': { item: 'conferencia' },
  parametros: { item: 'reservas' },
};
const SUBABAS_COMISSOES: Record<string, { item: string; parte?: string }> = {
  beneficiarios: { item: 'beneficiarios' },
  regras: { item: 'regras' },
  empresas: { item: 'empresas' },
  'centros-custo': { item: 'empresas' },
  sienge: { item: 'sienge' },
  cv: { item: 'cv', parte: 'comissoes' },
  fixos: { item: 'fixos' },
};

/**
 * Qual item e parte abrir a partir de `?aba=` e `?sub=`. Aceita os nomes novos e os do painel antigo; o que não existe
 * ou não é visível cai na Visão geral (ou no primeiro item visível) e na primeira parte do item.
 */
export function resolverAberto(aba: string | null, sub: string | null, itens: ItemVisivel[]): { item: ItemVisivel | undefined; parte: string | undefined } {
  let alvo: { item: string; parte?: string } | undefined;
  if (aba === 'cv' && sub === 'reserva') alvo = { item: 'reservas' };
  else if (aba === 'comissoes') alvo = SUBABAS_COMISSOES[sub ?? ''] ?? { item: 'regras' };
  else if (aba && ABAS_ANTIGAS[aba] && !itens.some((i) => i.id === aba && i.partes.some((p) => p.id === sub))) {
    alvo = ABAS_ANTIGAS[aba];
  } else if (aba) alvo = { item: aba, parte: sub ?? undefined };

  const item = itens.find((i) => i.id === alvo?.item) ?? itens[0];
  if (!item) return { item: undefined, parte: undefined };
  const pedida = item.id === alvo?.item ? alvo?.parte : undefined;
  const parte = item.partes.some((p) => p.id === pedida) ? pedida : item.partes[0]?.id;
  return { item, parte };
}
