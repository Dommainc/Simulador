// Lógica pura da busca no CV (sem Deno): testada pelo Vitest em src/lib/cv/__tests__.

export type Modo = "igual" | "contem" | "codigo" | "em";
export type Condicao = { campo: string; valor: string; modo?: Modo };

/** minúsculas, sem acento, espaços e pontuação viram um espaço. */
export function normalizarTexto(s: unknown): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Código de bloco/unidade: "Bloco 01", "bl 1" e "01" são o mesmo; zeros à esquerda são ignorados. */
export function normalizarCodigo(s: unknown): string {
  const t = normalizarTexto(s).replace(/^(bloco|bl|torre|unidade|uni|un|apto|ap)\s*/, "").replace(/\s+/g, "");
  return /^\d+$/.test(t) ? String(Number(t)) : t;
}

function combinaCampo(valorLinha: unknown, c: Condicao): boolean {
  switch (c.modo ?? "igual") {
    case "contem":
      return normalizarTexto(valorLinha).includes(normalizarTexto(c.valor));
    case "codigo":
      return normalizarCodigo(valorLinha) === normalizarCodigo(c.valor);
    case "em": {
      // valor = lista separada por vírgula (ex.: ids de usuários): a linha entra se o campo for um deles.
      const alvo = normalizarTexto(valorLinha);
      return alvo !== "" && c.valor.split(",").map(normalizarTexto).includes(alvo);
    }
    default:
      return normalizarTexto(valorLinha) === normalizarTexto(c.valor);
  }
}

/** A linha atende todas as condições? Condição sem valor é ignorada. */
export function combina(linha: Record<string, unknown>, condicoes: Condicao[]): boolean {
  const ativas = condicoes.filter((c) => String(c.valor ?? "").trim() !== "");
  if (ativas.length === 0) return false;
  return ativas.every((c) => combinaCampo(linha[c.campo], c));
}

/**
 * Segredo colado no painel costuma vir com espaço ou quebra de linha no fim, o que o HTTP recusa
 * ("Invalid character in header content"). Remove as pontas e as aspas; `valido` diz se sobrou só
 * ASCII imprimível sem espaço.
 */
export function limparSegredo(bruto: string | undefined | null): { valor: string; valido: boolean } {
  const valor = String(bruto ?? "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
  return { valor, valido: valor.length > 0 && /^[\x21-\x7E]+$/.test(valor) };
}

/**
 * Classifica uma falha de rede para decidir o que fazer:
 *  - "dns": o endereço não existe (subdomínio errado) → avisar, não adianta tentar outro jeito;
 *  - "sem_permissao": o ambiente não deixa abrir conexão direta → tentar a alternativa por URL;
 *  - "outro": qualquer outra falha (tempo esgotado, conexão recusada…).
 */
export function classificarErroRede(nome: string, mensagem: string): "dns" | "sem_permissao" | "outro" {
  if (/dns error|failed to lookup|name or service not known|enotfound|getaddrinfo|could not resolve/i.test(mensagem)) return "dns";
  if (/^(NotCapable|PermissionDenied|NotSupported)$/.test(nome) || /not (supported|implemented|allowed|capable)|requires .*(net|permission)|permission/i.test(mensagem)) {
    return "sem_permissao";
  }
  return "outro";
}

/** Recursos de leitura permitidos (a função nunca repassa outros caminhos). */
export const RECURSOS: Record<string, string> = {
  reservas: "/reservas",
  condicoes: "/reservas/condicoes",
  comissoesReserva: "/reservas/comissoes",
  usuariosAdm: "/usuarios_administrativos",
  unidades: "/unidades",
  corretores: "/corretores",
  imobiliarias: "/imobiliarias",
};

/**
 * Consultas de cadastro por filtro exato (uma pessoa por chamada), fora do /cvdw. Trazem os dados de pagamento:
 *  - corretorCadastro: GET /api/v1/cadastros/corretores?id= → `informacoes_bancarias` (banco, agência, conta, favorecido, CPF do titular);
 *  - imobiliariaCadastro: GET /api/v1/cadastros/imobiliarias?nome= → banco, agência, conta, favorecido, CNPJ;
 *  - usuarioAdmCadastro: GET /api/v1/configuracoes/usuariosadm?idusuario_cv= → CPF e `dados_faturamento` (agência, conta);
 *  - empreendimentoCadastro / empresaCadastro: GET /api/v1/cadastros/empreendimentos e /empresas → a SPE do empreendimento
 *    (razão social, CNPJ, endereço) para o rodapé da OS. O CV devolve a lista inteira, sem filtrar pelo parâmetro.
 * Os parâmetros vão na query string (padrão dessas APIs) e só os nomes listados aqui são repassados.
 */
export const CONSULTAS: Record<string, { caminho: string; parametros: string[] }> = {
  corretorCadastro: { caminho: "/api/v1/cadastros/corretores", parametros: ["id", "documento", "nome"] },
  imobiliariaCadastro: { caminho: "/api/v1/cadastros/imobiliarias", parametros: ["nome"] },
  usuarioAdmCadastro: { caminho: "/api/v1/configuracoes/usuariosadm", parametros: ["idusuario_cv", "documento", "nome", "cpf_faturamento"] },
  empreendimentoCadastro: { caminho: "/api/v1/cadastros/empreendimentos", parametros: ["id", "idempreendimento", "nome"] },
  empresaCadastro: { caminho: "/api/v1/cadastros/empresas", parametros: ["id", "idempresa", "nome"] },
};

/** Filtra os parâmetros do pedido pelos permitidos na consulta; null se não sobrar nenhum com valor. */
export function parametrosDaConsulta(recurso: string, bruto: unknown): Record<string, string> | null {
  const permitidos = CONSULTAS[recurso]?.parametros ?? [];
  const origem = bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {};
  const saida: Record<string, string> = {};
  for (const k of permitidos) {
    const v = String(origem[k] ?? "").trim().slice(0, 120);
    if (v) saida[k] = v;
  }
  return Object.keys(saida).length > 0 ? saida : null;
}

export type Envelope = { pagina?: number; total_de_paginas?: number; total_de_registros?: number; dados?: unknown };

export function lerEnvelope(corpo: unknown): { linhas: Record<string, unknown>[]; totalPaginas: number } | null {
  const e = corpo as Envelope | null;
  if (!e || !Array.isArray(e.dados)) return null;
  return { linhas: e.dados as Record<string, unknown>[], totalPaginas: Number(e.total_de_paginas ?? 1) || 1 };
}

/** "AAAA-MM-DD" ou "AAAA-MM-DD HH:MM:SS" (o CV filtra por a_partir_data_referencia). Qualquer outra coisa é descartada. */
export function dataReferenciaValida(valor: unknown): string | null {
  const s = String(valor ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(s) ? s : null;
}

/** a_partir_referencia: inteiro positivo (o CV devolve os dados a partir desse id, em ordem decrescente). */
export function referenciaValida(valor: unknown): number | null {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 && n < 1e12 ? n : null;
}

/** Quantas páginas lê ao mesmo tempo depois da primeira. */
export const PAGINAS_EM_PARALELO = 3;

export function limitarPaginas(pedido: unknown): number {
  const n = Number(pedido);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, 12) : 8;
}
