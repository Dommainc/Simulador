import { banco as supabase } from "@/lib/comissoes/banco";

export type RecursoSienge = "empresas" | "centrosCusto" | "documentos" | "indexadores" | "planos";

export type LinhaSienge = {
  codigo: string;
  nome: string;
  razao?: string;
  cnpj?: string;
  /** Centros de custo: código da empresa dona. */
  empresa?: string;
};

export class ErroSienge extends Error {
  constructor(
    public codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** Uma página da listagem, pela função sienge-proxy (o usuário e a senha da API nunca chegam ao navegador). */
export async function listarPaginaSienge(recurso: RecursoSienge, pagina: number): Promise<{ linhas: LinhaSienge[]; temMais: boolean }> {
  const { data, error } = await supabase.functions.invoke("sienge-proxy", { body: { recurso, pagina } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const corpo = await ctx.json();
        throw new ErroSienge(corpo.erro ?? "sienge_erro", corpo.mensagem ?? "Não foi possível consultar o Sienge.");
      } catch (e) {
        if (e instanceof ErroSienge) throw e;
      }
    }
    throw new ErroSienge("sienge_rede", "Não foi possível falar com o servidor.");
  }
  return { linhas: (data?.linhas ?? []) as LinhaSienge[], temMais: data?.temMais === true };
}

export type LeitorSienge = (recurso: RecursoSienge, aoProgredir?: (lidos: number) => void) => Promise<LinhaSienge[]>;

const MAX_PAGINAS = 100;

/**
 * Acrescenta à lista só os códigos ainda não vistos. Alguns recursos devolvem a lista inteira em cada página (ignoram o deslocamento),
 * então a leitura para quando uma página não traz nada novo, em vez de repetir até o limite.
 */
export function acrescentarNovas(todas: LinhaSienge[], vistos: Set<string>, linhas: LinhaSienge[]): number {
  let novas = 0;
  for (const l of linhas) {
    if (vistos.has(l.codigo)) continue;
    vistos.add(l.codigo);
    todas.push(l);
    novas++;
  }
  return novas;
}

/** Lê todas as páginas de um recurso, sem repetir códigos. */
export const lerTudoSienge: LeitorSienge = async (recurso, aoProgredir) => {
  const todas: LinhaSienge[] = [];
  const vistos = new Set<string>();
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const r = await listarPaginaSienge(recurso, pagina);
    const novas = acrescentarNovas(todas, vistos, r.linhas);
    aoProgredir?.(todas.length);
    if (!r.temMais || novas === 0) break;
  }
  return todas;
};
