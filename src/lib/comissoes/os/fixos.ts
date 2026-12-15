import type { PessoaCV } from "@/lib/comissoes/cv/pessoas";
import { pessoaVazia } from "./montar";
import type { Pessoa } from "./tipos";

/** Beneficiários que são sempre a mesma pessoa, em toda OS (não dependem do CV). */
export const BENEFICIARIOS_FIXOS: Record<string, string> = {
  diretor: "Carolina Salgado",
  diretorVendas: "Yuri Ricardo Salvador",
};

/**
 * Código de cada beneficiário fixo no CV (`para` + `quem`), para a comissão dele entrar na reserva. Os dois são usuários
 * administrativos (UA); o `quem` é o código do usuário no CV. Assim a OS não depende de achar a pessoa pelo nome na lista da reserva.
 */
export const CODIGO_CV_FIXO: Record<string, { para: string; quem: string }> = {
  diretor: { para: "UA", quem: "137" },
  diretorVendas: { para: "UA", quem: "44" },
};

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Coordenador do time do corretor (quando existe): valor fixo de R$ 200. */
export const VALOR_FIXO_COORDENADOR_CENTAVOS = 20000;

/**
 * Gerente de treinamento e cultura: sempre a mesma pessoa, com valor fixo, além do gerente do time do corretor.
 * Entra em toda OS cuja regra tem o papel gerente (papel próprio, fora das regras).
 */
export const PAPEL_GERENTE_TREINAMENTO = "gerenteTreinamento";
export const GERENTE_TREINAMENTO = { nome: "Marcos Antônio da Silva Tomé", valorFixoCentavos: 30000 };

/** É a pessoa fixa do gerente de treinamento (para não confundi-la com o gerente do time). */
export const ehGerenteTreinamento = (nome: string) => normalizar(nome) === normalizar(GERENTE_TREINAMENTO.nome);

/**
 * O gerente de treinamento e cultura com o valor fixo. Se o CV já lista essa mesma pessoa nas comissões da reserva, usa o
 * cadastro do CV (mais completo); senão, os dados de pagamento vêm do que já foi salvo para ela.
 */
export function pessoaGerenteTreinamento(
  doCV: PessoaCV[] | undefined,
  converter: (p: PessoaCV) => Pessoa,
  valorFixoCentavos = GERENTE_TREINAMENTO.valorFixoCentavos,
  codigoCV?: { para: string; quem: string },
): Pessoa {
  const doCadastro = doCV?.find((p) => ehGerenteTreinamento(p.nome));
  const base = doCadastro ? converter(doCadastro) : { ...pessoaVazia(), nome: { valor: GERENTE_TREINAMENTO.nome, origem: "config" as const } };
  // O código do CV vem das configurações: sem ele, a comissão dele não vai ao CV.
  return { ...base, ...(codigoCV ? { cv: codigoCV } : {}), valorCvCentavos: null, valorFixoCentavos };
}

/**
 * A pessoa fixa do papel, ou `null` se o papel não é fixo. Os dados de pagamento (CPF, banco, Pix) vêm do que já foi salvo
 * para ela numa OS anterior (as correções são achadas pelo nome); na primeira vez, preenche-se uma vez e fica salvo.
 * Se o CV já lista essa mesma pessoa nas comissões da reserva, usa o cadastro do CV (mais completo).
 */
export function pessoaFixa(papel: string, doCV: PessoaCV[] | undefined, converter: (p: PessoaCV) => Pessoa, codigos: Record<string, { para: string; quem: string }> = CODIGO_CV_FIXO): Pessoa | null {
  const nome = BENEFICIARIOS_FIXOS[papel];
  if (!nome) return null;
  const codigo = codigos[papel];
  const doCadastro = doCV?.find((p) => normalizar(p.nome) === normalizar(nome));
  if (doCadastro) return { ...converter(doCadastro), ...(codigo ? { cv: codigo } : {}) };
  return { ...pessoaVazia(), nome: { valor: nome, origem: "config" }, ...(codigo ? { cv: codigo } : {}) };
}

/** Pessoa da OS a partir de um beneficiário cadastrado (usado quando o papel da regra tem beneficiário fixo vinculado). */
export function pessoaDeBeneficiario(b: { nome: string; documento: string | null; banco: string | null; agencia: string | null; conta: string | null; titular: string | null; pix: string | null }): Pessoa {
  const valores: Record<string, string> = { nome: b.nome, documento: b.documento ?? "", banco: b.banco ?? "", agencia: b.agencia ?? "", conta: b.conta ?? "", pix: b.pix ?? "", titular: b.titular || b.nome };
  const pessoa = pessoaVazia();
  for (const c of Object.keys(valores)) (pessoa as unknown as Record<string, unknown>)[c] = { valor: valores[c], origem: "config" };
  return pessoa;
}
