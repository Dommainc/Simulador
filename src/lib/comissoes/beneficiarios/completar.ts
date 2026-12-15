import { apenasDigitos, normalizar } from "@/lib/comissoes/os/chave";
import type { Campo, Pessoa } from "@/lib/comissoes/os/tipos";

/** O que a OS precisa saber do cadastro de beneficiários. */
export type CadastroPessoa = {
  tipo: string;
  id_cv: string | null;
  nome: string;
  documento: string | null;
  banco: string | null;
  agencia: string | null;
  conta: string | null;
  titular: string | null;
  pix: string | null;
};

/** Código `para` do CV → tipo do cadastro. */
const TIPO_DO_PARA: Record<string, string> = { CR: "corretor", CC: "corretor", UA: "usuario", CP: "usuario", IR: "imobiliaria", IC: "imobiliaria", CO: "imobiliaria", UI: "imobiliaria" };

/** Acha a pessoa no cadastro: pelo id do CV, depois pelo CPF/CNPJ e, por último, pelo nome (só se for o único com esse nome). */
export function acharCadastro(pessoa: Pessoa, cadastros: CadastroPessoa[]): CadastroPessoa | null {
  if (pessoa.cv) {
    const tipo = TIPO_DO_PARA[pessoa.cv.para];
    const porId = cadastros.find((c) => c.tipo === tipo && c.id_cv === String(pessoa.cv!.quem));
    if (porId) return porId;
  }
  const doc = apenasDigitos(pessoa.documento.valor);
  if (doc.length >= 11) {
    const porDoc = cadastros.filter((c) => c.documento && apenasDigitos(c.documento) === doc);
    if (porDoc.length === 1) return porDoc[0];
  }
  const nome = normalizar(pessoa.nome.valor);
  if (nome) {
    const porNome = cadastros.filter((c) => normalizar(c.nome) === nome);
    if (porNome.length === 1) return porNome[0];
    // Mesmo nome em mais de um cadastro (ex.: o fixo e o do CV): o fixo é o que a OS usa quando não há id do CV.
    const fixos = porNome.filter((c) => c.tipo === "fixo");
    if (fixos.length === 1) return fixos[0];
  }
  return null;
}

const doCadastro = (valor: string): Campo => ({ valor, origem: "config" });

/**
 * Completa a pessoa com o cadastro de beneficiários. A chave Pix do cadastro vale mais que a de correções antigas (só o que
 * foi digitado à mão nesta OS vale mais que ela); os demais campos só entram onde a pessoa ainda está sem valor.
 */
export function aplicarCadastro(pessoa: Pessoa, cadastros: CadastroPessoa[]): Pessoa {
  if (cadastros.length === 0) return pessoa;
  const c = acharCadastro(pessoa, cadastros);
  if (!c) return pessoa;
  const resultado = { ...pessoa };
  if (c.pix && pessoa.pix.origem !== "manual") resultado.pix = doCadastro(c.pix);
  else if (c.pix && !pessoa.pix.valor) resultado.pix = doCadastro(c.pix);
  for (const campo of ["documento", "banco", "agencia", "conta", "titular"] as const) {
    if (c[campo] && !pessoa[campo].valor) resultado[campo] = doCadastro(c[campo]!);
  }
  return resultado;
}
