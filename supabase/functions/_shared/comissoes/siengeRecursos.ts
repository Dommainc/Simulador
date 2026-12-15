// Lógica pura do sienge-proxy (sem Deno): testada pelo Vitest em src/lib/sienge/__tests__.
// A função só LÊ o Sienge (GET). Nunca cria, altera nem apaga nada lá.

export type RecursoSienge = "empresas" | "centrosCusto" | "documentos" | "indexadores" | "planos";

/** Rotas de listagem permitidas (a função nunca repassa outros caminhos). */
export const ROTAS: Record<RecursoSienge, string> = {
  empresas: "/companies",
  centrosCusto: "/cost-centers",
  documentos: "/document-identifications",
  indexadores: "/indexers",
  planos: "/payment-categories",
};

export const LIMITE_POR_PAGINA = 200;

export type LinhaSienge = {
  codigo: string;
  nome: string;
  /** Empresas: razão social (o `nome` é o nome fantasia, quando existe). */
  razao?: string;
  cnpj?: string;
  /** Centros de custo: código da empresa dona. */
  empresa?: string;
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export const recursoValido = (r: unknown): r is RecursoSienge => typeof r === "string" && Object.prototype.hasOwnProperty.call(ROTAS, r);

/** Subdomínio do Sienge: só letras minúsculas, números e hífen. */
export const subdominioValido = (s: string) => /^[a-z0-9-]+$/i.test(s);

export const baseDoSienge = (subdominio: string) => `https://api.sienge.com.br/${subdominio}/public/api/v1`;

/** URL de uma página da listagem (páginas começam em 1). */
export function urlDaPagina(base: string, recurso: RecursoSienge, pagina: number): string {
  const p = Number.isInteger(pagina) && pagina >= 1 ? pagina : 1;
  const extra = recurso === "documentos" ? "&active=true" : "";
  return `${base}${ROTAS[recurso]}?limit=${LIMITE_POR_PAGINA}&offset=${(p - 1) * LIMITE_POR_PAGINA}${extra}`;
}

/** Cabeçalho de autenticação HTTP Basic (usuário e senha da API do Sienge). */
export function cabecalhoBasic(usuario: string, senha: string): string {
  return `Basic ${btoa(unescape(encodeURIComponent(`${usuario}:${senha}`)))}`;
}

/**
 * Segredo colado no painel costuma vir com espaço ou quebra de linha. Remove as pontas e as aspas;
 * `valido` diz se sobrou só ASCII imprimível sem espaço.
 */
export function limparSegredo(bruto: string | undefined | null): { valor: string; valido: boolean } {
  const valor = String(bruto ?? "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
  return { valor, valido: valor.length > 0 && /^[\x21-\x7E]+$/.test(valor) };
}

const CHAVES_DA_LISTA = ["results", "items", "data", "content", "costCenters", "companies", "indexers", "documents"];

function listaDe(corpo: unknown): Record<string, unknown>[] {
  if (Array.isArray(corpo)) return corpo.filter((l): l is Record<string, unknown> => !!l && typeof l === "object");
  if (!corpo || typeof corpo !== "object") return [];
  const o = corpo as Record<string, unknown>;
  for (const k of CHAVES_DA_LISTA) if (Array.isArray(o[k])) return listaDe(o[k]);
  return [];
}

/** Lista de linhas e o total de registros (quando o Sienge informa), a partir da resposta de uma página. */
export function normalizarPagina(corpo: unknown): { linhas: LinhaSienge[]; total: number | null } {
  const linhas: LinhaSienge[] = [];
  for (const l of listaDe(corpo)) {
    const codigo = texto(l.id ?? l.code ?? l.codigo);
    if (!codigo) continue;
    const razao = texto(l.name);
    const nome = texto(l.tradeName) || razao || texto(l.description) || texto(l.nome);
    const linha: LinhaSienge = { codigo, nome };
    if (razao && razao !== nome) linha.razao = razao;
    const cnpj = texto(l.cnpj);
    if (cnpj) linha.cnpj = cnpj;
    const empresa = texto(l.idCompany ?? l.companyId);
    if (empresa) linha.empresa = empresa;
    linhas.push(linha);
  }
  const contagem = (corpo as { resultSetMetadata?: { count?: unknown } } | null)?.resultSetMetadata?.count;
  const total = typeof contagem === "number" && Number.isFinite(contagem) ? contagem : null;
  return { linhas, total };
}

/** Há mais páginas? Pelo total, se o Sienge informou; senão, pela página ter vindo cheia. */
export function temMaisPaginas(pagina: number, quantidadeLida: number, total: number | null): boolean {
  if (total !== null) return pagina * LIMITE_POR_PAGINA < total;
  return quantidadeLida >= LIMITE_POR_PAGINA;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Confere um título (POST /bills) antes de mandar ao Sienge. Devolve a mensagem do primeiro problema, ou null se estiver completo.
 * Só o que é obrigatório pelo título avulso; o Sienge confere o resto.
 */
export function validarTitulo(t: unknown): string | null {
  if (!t || typeof t !== "object") return "Título ausente.";
  const o = t as Record<string, unknown>;
  for (const campo of ["debtorId", "creditorId", "indexId"]) {
    if (!Number.isInteger(o[campo]) || (o[campo] as number) < 0) return `Falta ou é inválido: ${campo}.`;
  }
  // O código do documento pode ser número ou texto (ex.: "NF" ou "5").
  const doc = o.documentIdentificationId;
  if (!(Number.isInteger(doc) && (doc as number) >= 0) && !(typeof doc === "string" && doc.trim() !== "")) return "Falta o código do documento (NF).";
  if (typeof o.documentNumber !== "string" || o.documentNumber.trim() === "") return "Falta o número do documento.";
  if (o.documentNumber.length > 20) return "O número do documento passa de 20 caracteres (limite do Sienge).";
  if (typeof o.totalInvoiceAmount !== "number" || !(o.totalInvoiceAmount > 0)) return "O valor do título precisa ser maior que zero.";
  for (const campo of ["issueDate", "dueDate", "billDate", "baseDate"]) {
    if (typeof o[campo] !== "string" || !DATA.test(o[campo] as string)) return `Data inválida: ${campo}.`;
  }
  if (!Number.isInteger(o.installmentsNumber) || (o.installmentsNumber as number) < 1) return "O número de parcelas precisa ser pelo menos 1.";
  return null;
}
