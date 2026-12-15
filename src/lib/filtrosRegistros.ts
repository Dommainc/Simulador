/**
 * Filtros da tela Meus Registros.
 *
 * A lógica fica aqui, fora do componente, para ser testada. Todos os filtros são
 * combinados por E: a simulação precisa passar em todos os que estiverem ativos.
 */

export type StatusFiltro = 'todos' | 'rascunho' | 'aguardando_aprovacao' | 'aprovada' | 'rejeitada' | 'cancelada';

export interface FiltrosRegistros {
  busca: string;
  empreendimento: string; // 'todos' ou o nome
  status: StatusFiltro;
  corretor: string;       // 'todos' ou o id do usuário (só quem vê a equipe)
  criadoPor: string;      // 'todos' ou o id de quem criou a simulação (só quem vê a equipe)
  imobiliaria: string;    // 'todos' ou o nome (só quem vê a equipe)
  de: string;             // AAAA-MM-DD (data de criação)
  ate: string;            // AAAA-MM-DD
  valorMin: string;       // texto digitado; "250000" ou "250.000,50"
  valorMax: string;
}

export const FILTROS_VAZIOS: FiltrosRegistros = {
  busca: '',
  empreendimento: 'todos',
  status: 'todos',
  corretor: 'todos',
  criadoPor: 'todos',
  imobiliaria: 'todos',
  de: '',
  ate: '',
  valorMin: '',
  valorMax: '',
};

export const ROTULO_STATUS: Record<Exclude<StatusFiltro, 'todos'>, string> = {
  rascunho: 'Rascunho',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada',
  cancelada: 'Cancelada',
};

/** Campos da simulação que o filtro usa. */
export interface RegistroFiltravel {
  id: string;
  created_at: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  status: string | null;
  user_id: string;
  dados_completos?: any;
}

export interface ContextoFiltros {
  /** id do usuário → nome do corretor (só preenchido para quem vê a equipe). */
  nomeCorretor: Record<string, string>;
  /** id da simulação → nome da imobiliária. */
  imobiliariaPorSimulacao: Record<string, string>;
}

/** Minúsculas e sem acento: "São" encontra "sao". */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

const soDigitos = (v: string) => v.replace(/\D/g, '');

/** "250000", "250.000" (= 250 mil), "250.000,50" ou "R$ 250.000,50" → número; vazio ou inválido → null. */
export function lerValor(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, '');
  if (!limpo) return null;
  // "250.000" e "1.250.000" são milhares (formato brasileiro); "250.5" é decimal.
  const milhares = /^\d{1,3}(\.\d{3})+$/.test(limpo);
  const normal = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : milhares ? limpo.replace(/\./g, '') : limpo;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

/** Início do dia (00:00) e fim do dia (23:59:59.999) no horário local. */
const inicioDoDia = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const fimDoDia = (iso: string) => new Date(`${iso}T23:59:59.999`).getTime();

function textoParaBusca(r: RegistroFiltravel, ctx: ContextoFiltros): string {
  const d = r.dados_completos ?? {};
  const clientes: { full_name?: string }[] = Array.isArray(d.clients) ? d.clients : [];
  return normalizar([
    r.cliente_nome,
    r.empreendimento ?? '',
    ctx.nomeCorretor[r.user_id] ?? '',
    ctx.imobiliariaPorSimulacao[r.id] ?? '',
    [d.property?.block, d.property?.unit].filter(Boolean).join(' '),
    ...clientes.map((c) => c.full_name ?? ''),
  ].join(' | '));
}

function cpfsDoRegistro(r: RegistroFiltravel): string[] {
  const clientes: { cpf?: string }[] = Array.isArray(r.dados_completos?.clients) ? r.dados_completos.clients : [];
  return clientes.map((c) => soDigitos(c.cpf ?? '')).filter(Boolean);
}

export function passaNosFiltros(r: RegistroFiltravel, f: FiltrosRegistros, ctx: ContextoFiltros): boolean {
  const busca = normalizar(f.busca);
  if (busca) {
    const naTexto = textoParaBusca(r, ctx).includes(busca);
    // Com 3 dígitos ou mais, a busca também procura em CPF (com ou sem pontuação).
    const digitos = soDigitos(f.busca);
    const noCpf = digitos.length >= 3 && cpfsDoRegistro(r).some((c) => c.includes(digitos));
    if (!naTexto && !noCpf) return false;
  }

  if (f.empreendimento !== 'todos' && r.empreendimento !== f.empreendimento) return false;
  if (f.status !== 'todos' && (r.status || 'rascunho') !== f.status) return false;
  if (f.corretor !== 'todos' && r.user_id !== f.corretor) return false;
  if (f.criadoPor !== 'todos' && r.user_id !== f.criadoPor) return false;
  if (f.imobiliaria !== 'todos' && ctx.imobiliariaPorSimulacao[r.id] !== f.imobiliaria) return false;

  if (f.de || f.ate) {
    const criada = new Date(r.created_at).getTime();
    if (f.de && criada < inicioDoDia(f.de)) return false;
    if (f.ate && criada > fimDoDia(f.ate)) return false;
  }

  const min = lerValor(f.valorMin);
  const max = lerValor(f.valorMax);
  if (min != null || max != null) {
    const valor = r.valor_venda;
    if (valor == null) return false;
    if (min != null && valor < min) return false;
    if (max != null && valor > max) return false;
  }

  return true;
}

export function filtrarRegistros<T extends RegistroFiltravel>(lista: T[], f: FiltrosRegistros, ctx: ContextoFiltros): T[] {
  return lista.filter((r) => passaNosFiltros(r, f, ctx));
}

/** Quantos filtros estão ligados (a busca por texto conta como um). */
export function contarFiltrosAtivos(f: FiltrosRegistros): number {
  return [
    f.busca.trim() !== '',
    f.empreendimento !== 'todos',
    f.status !== 'todos',
    f.corretor !== 'todos',
    f.criadoPor !== 'todos',
    f.imobiliaria !== 'todos',
    f.de !== '' || f.ate !== '',
    lerValor(f.valorMin) != null || lerValor(f.valorMax) != null,
  ].filter(Boolean).length;
}
