/**
 * "Agrupar por cliente" em Meus registros: as simulações do mesmo cliente ficam
 * juntas, debaixo de um título com o nome e o CPF do cliente principal.
 */

export interface RegistroComCliente {
  cliente_nome: string;
  dados_completos?: { clients?: { full_name?: string; cpf?: string }[] } | null;
}

export interface GrupoDeCliente<T> {
  chave: string;
  nome: string;
  /** CPF formatado (000.000.000-00) ou vazio. */
  cpf: string;
  itens: T[];
}

const soDigitos = (s: string | undefined) => (s ?? '').replace(/\D/g, '');
const normalizarNome = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function formatarCpf(d: string): string {
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d;
}

/** Chave do grupo: o CPF do primeiro cliente (só dígitos); sem CPF, o nome normalizado. */
export function chaveDoCliente(r: RegistroComCliente): string {
  const cpf = soDigitos(r.dados_completos?.clients?.[0]?.cpf);
  if (cpf) return `cpf:${cpf}`;
  return `nome:${normalizarNome(r.cliente_nome || r.dados_completos?.clients?.[0]?.full_name || '')}`;
}

/** Agrupa mantendo a ordem atual da lista: o grupo aparece onde está a sua primeira simulação. */
export function agruparPorCliente<T extends RegistroComCliente>(lista: T[]): GrupoDeCliente<T>[] {
  const grupos = new Map<string, GrupoDeCliente<T>>();
  for (const r of lista) {
    const chave = chaveDoCliente(r);
    const g = grupos.get(chave);
    if (g) {
      g.itens.push(r);
      continue;
    }
    grupos.set(chave, {
      chave,
      nome: r.cliente_nome || r.dados_completos?.clients?.[0]?.full_name || 'Cliente sem nome',
      cpf: formatarCpf(soDigitos(r.dados_completos?.clients?.[0]?.cpf)),
      itens: [r],
    });
  }
  return [...grupos.values()];
}

/** A escolha fica guardada no navegador, como "Ocultar valores". */
export const CHAVE_AGRUPAR_POR_CLIENTE = 'simulador:agrupar-por-cliente';

export function lerAgruparPorCliente(): boolean {
  try {
    return localStorage.getItem(CHAVE_AGRUPAR_POR_CLIENTE) === '1';
  } catch {
    return false;
  }
}

export function salvarAgruparPorCliente(ligado: boolean): void {
  try {
    localStorage.setItem(CHAVE_AGRUPAR_POR_CLIENTE, ligado ? '1' : '0');
  } catch {
    /* armazenamento bloqueado: a tela segue funcionando, só não lembra */
  }
}
