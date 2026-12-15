/** Normaliza texto para chaves: minúsculas, sem acento, espaços e pontuação viram "-". */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Remove zeros à esquerda de bloco/unidade numéricos ("01" e "1" são o mesmo bloco). */
function normalizarCodigo(texto: string): string {
  const n = normalizar(texto).replace(/^(bloco|bl|unidade|uni|un|apto|ap)-?/, "");
  return /^\d+$/.test(n) ? String(Number(n)) : n;
}

/** Identifica a venda com ou sem CV: "empreendimento|bloco|unidade". */
export function vendaChave(empreendimento: string, bloco: string, unidade: string): string {
  return [normalizar(empreendimento), normalizarCodigo(bloco), normalizarCodigo(unidade)].join("|");
}

/** "01" → "Bl 01"; "Bloco 01" fica como está. Idem para unidade ("Un 305"). */
export function rotuloCurto(prefixo: "Bl" | "Un", valor: string): string {
  const v = valor.trim();
  const jaTem = prefixo === "Bl" ? /^bl(oco)?\b/i.test(v) : /^(un(idade)?|uni|apto?)\b/i.test(v);
  return jaTem ? v : `${prefixo} ${v}`;
}

/** Só os dígitos de um CPF/CNPJ. */
export function apenasDigitos(documento: string): string {
  return documento.replace(/\D/g, "");
}

export function documentoValido(documento: string): boolean {
  const d = apenasDigitos(documento);
  return d.length === 11 || d.length === 14;
}
