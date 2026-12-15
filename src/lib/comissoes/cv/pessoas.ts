import { centavosDoCV, type ReservaCV } from "./mapear";
import { CAMPOS_PESSOA, type Pessoa } from "@/lib/comissoes/os/tipos";
import { mesclarDados, type DadosPagamento } from "./cadastros";

/**
 * Pessoas da reserva no CV (quem recebe cada comissão). Conferido com os dados reais de uma reserva:
 *  - /reservas/comissoes: uma linha por regra. `ativo` "S" = regra atual; "N" = versão antiga, substituída.
 *    `para`: UA = usuário administrativo, CP = coordenador do produto, CR = corretor da reserva,
 *    IR/IC/CO = imobiliária, CC = outro corretor. `quem` = id; `valor` = valor da comissão; `descricao` costuma vir vazia.
 *  - /usuarios_administrativos: `idusuario`, `usuario` (nome) e `perfil` ("Diretor de Vendas", "Gerente Domma"…).
 *    CPF e dados bancários NÃO vêm por essa API (só cidade/endereço): ficam por conta do cadastro manual da OS.
 */
export type PessoaCV = {
  chave: string;
  /** Texto do seletor: "Nome — perfil". */
  rotulo: string;
  para: string;
  quem: string;
  descricao: string;
  /** Perfil do usuário no CV (diz o papel: "Diretor de Vendas", "Gerente Domma SG"…). */
  perfil: string;
  nome: string;
  documento: string;
  banco: string;
  agencia: string;
  conta: string;
  pix: string;
  titular: string;
  /** Soma dos valores das regras atuais desta pessoa na reserva. */
  valorCentavos: number | null;
  percentual: number | null;
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

const norm = (s: unknown) =>
  texto(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

type DadosPessoa = Pick<PessoaCV, "nome" | "documento" | "banco" | "agencia" | "conta" | "pix" | "titular">;

/** Procura nos campos de um cadastro: nome, CPF/CNPJ, banco, agência, conta, Pix e titular (pelo nome do campo). */
export function extrairDadosPessoa(reg: ReservaCV | null | undefined): DadosPessoa {
  const vazio: DadosPessoa = { nome: "", documento: "", banco: "", agencia: "", conta: "", pix: "", titular: "" };
  if (!reg) return vazio;
  const chaves = Object.keys(reg);
  const achar = (incluir: RegExp, excluir?: RegExp) => {
    for (const k of chaves) {
      if (incluir.test(k) && !(excluir && excluir.test(k))) {
        const v = texto(reg[k]);
        if (v) return v;
      }
    }
    return "";
  };
  const comDigito = (principal: string, digito: string) => (principal && digito ? `${principal}-${digito}` : principal);

  return {
    nome: texto(reg.usuario) || texto(reg.nome) || texto(reg.nome_completo),
    documento: achar(/(^|_)(documento|cpf|cnpj)($|_)/, /titular|favorecido|tipo|faturamento/),
    banco: achar(/^banco(_nome|_faturamento)?$/) || achar(/^nome_banco$/),
    agencia: comDigito(achar(/agencia/, /digito|nome/), achar(/digito_agencia/)),
    conta: comDigito(achar(/conta/, /digito|tipo/), achar(/digito_conta/)),
    pix: achar(/pix/),
    titular: achar(/(titular|favorecido)/, /cpf|cnpj|tipo|doc/),
  };
}

/** Códigos de `para` que são pessoas internas da Domma (usuário administrativo, coordenador do produto). */
const PARA_INTERNO = new Set(["UA", "CP"]);
const PALAVRAS_DE_PAPEL = /gerente|gerencia|diretor|diretoria|coordenador|viabilizador/;

/** Regra atual? (`ativo` "N" é versão antiga; sem o campo, considera atual). */
const regraAtual = (l: ReservaCV) => texto(l.ativo).toUpperCase() !== "N";

/** `para` de quem é corretor: CR = corretor da reserva (destinatário principal no house), CC = outro corretor. */
export const ehCorretor = (para: string) => para === "CR" || para === "CC";

/** `corretorDaReserva`: inclui o corretor da reserva (CR), que a tela mostra como recebedor do valor principal. */
export type OpcoesPessoas = { corretorDaReserva?: boolean };

/**
 * Linhas atuais de /reservas/comissoes que viram pessoas: as da Domma (UA, CP) e corretores adicionais (CC); com
 * `corretorDaReserva`, também o corretor da reserva (CR, que leva o valor principal da OS no house).
 */
export function linhasDePessoas(comissoes: ReservaCV[] | null | undefined, op: OpcoesPessoas = {}): ReservaCV[] {
  return (comissoes ?? []).filter((l) => {
    if (!regraAtual(l)) return false;
    const para = texto(l.para).toUpperCase();
    if (para === "CR") return op.corretorDaReserva === true;
    return PARA_INTERNO.has(para) || para === "CC" || (!["IC", "IR", "CO", "UI"].includes(para) && PALAVRAS_DE_PAPEL.test(norm(l.descricao)));
  });
}

const ids = (linhas: ReservaCV[]) => [...new Set(linhas.map((l) => texto(l.quem)).filter(Boolean))];

/** Ids (`quem`) dos usuários administrativos das linhas atuais (para buscar o cadastro em /usuarios_administrativos). */
export function idsDeUsuarios(comissoes: ReservaCV[] | null | undefined, op: OpcoesPessoas = {}): string[] {
  return ids(linhasDePessoas(comissoes, op).filter((l) => !ehCorretor(texto(l.para).toUpperCase())));
}

/** Ids (`quem`) dos corretores (CC e, se pedido, CR), para buscar o cadastro em /corretores (traz nome, CPF, banco, agência e conta). */
export function idsDeCorretores(comissoes: ReservaCV[] | null | undefined, op: OpcoesPessoas = {}): string[] {
  return ids(linhasDePessoas(comissoes, op).filter((l) => ehCorretor(texto(l.para).toUpperCase())));
}

/** Quem precisa de consulta de cadastro (dados de pagamento): uma entrada por pessoa (`para` + `quem`). */
export function pessoasDasComissoes(comissoes: ReservaCV[] | null | undefined, op: OpcoesPessoas = {}): { chave: string; para: string; quem: string }[] {
  const vistos = new Map<string, { chave: string; para: string; quem: string }>();
  for (const l of linhasDePessoas(comissoes, op)) {
    const para = texto(l.para).toUpperCase();
    const quem = texto(l.quem);
    if (quem) vistos.set(`${para}|${quem}`, { chave: `${para}|${quem}`, para, quem });
  }
  return [...vistos.values()];
}

/**
 * @param cadastros dados de pagamento lidos dos cadastros individuais do CV, por `para|quem`; o que vier preenchido
 *   por eles vale mais do que o das listas.
 */
export function montarPessoasCV(
  comissoes: ReservaCV[] | null | undefined,
  usuarios: ReservaCV[] | null | undefined,
  corretores?: ReservaCV[] | null,
  cadastros: Record<string, Partial<DadosPagamento>> = {},
  op: OpcoesPessoas = {},
): PessoaCV[] {
  const porId = new Map((usuarios ?? []).map((u) => [texto(u.idusuario ?? u.referencia), u]));
  const porIdCorretor = new Map((corretores ?? []).map((c) => [texto(c.idcorretor ?? c.referencia), c]));
  const idsVistos = new Set<string>();
  const grupos = new Map<string, PessoaCV>();

  for (const l of linhasDePessoas(comissoes, op)) {
    // A mesma linha repetida não conta duas vezes.
    const id = texto(l.id);
    if (id) {
      if (idsVistos.has(id)) continue;
      idsVistos.add(id);
    }
    const para = texto(l.para).toUpperCase();
    const quem = texto(l.quem);
    const descricao = texto(l.descricao);
    // Corretores (CR e CC): o nome e os dados bancários vêm do cadastro de corretores; os demais, do de usuários.
    const usuario = ehCorretor(para) ? porIdCorretor.get(quem) : porId.get(quem);
    const perfil = ehCorretor(para) ? "Corretor" : texto(usuario?.perfil);
    const valor = centavosDoCV(l.valor);
    const pct = Number(l.porcentagem);
    const porcentagem = Number.isFinite(pct) && pct > 0 ? pct : null;

    // Uma pessoa com mais de uma regra atual na reserva recebe a soma.
    const chave = `${para}|${quem}`;
    const existente = grupos.get(chave);
    if (existente) {
      existente.valorCentavos = valor === null ? existente.valorCentavos : (existente.valorCentavos ?? 0) + valor;
      existente.percentual = porcentagem === null ? existente.percentual : (existente.percentual ?? 0) + porcentagem;
      if (descricao && !existente.descricao.includes(descricao)) existente.descricao = [existente.descricao, descricao].filter(Boolean).join(" + ");
      continue;
    }

    const dados = mesclarDados(extrairDadosPessoa(usuario), cadastros[chave]);
    grupos.set(chave, {
      chave,
      rotulo: `${dados.nome || "(sem nome no CV)"} — ${perfil || descricao || para || "sem perfil"}`,
      para,
      quem,
      descricao,
      perfil,
      ...dados,
      valorCentavos: valor,
      percentual: porcentagem,
    });
  }
  return [...grupos.values()];
}

/** Palavras do perfil/descrição que indicam cada papel (ordem = prioridade). */
const REGRAS_DE_PAPEL: { papel: string; casa: (t: string) => boolean }[] = [
  { papel: "diretorVendas", casa: (t) => /diretor|diretoria/.test(t) && /vendas|comercial/.test(t) },
  { papel: "diretor", casa: (t) => /diretor|diretoria/.test(t) },
  { papel: "coordenador", casa: (t) => /coordenador|coordenacao/.test(t) },
  { papel: "viabilizador", casa: (t) => /viabilizador/.test(t) },
  { papel: "gerenciaDomma", casa: (t) => /gerencia|gerente/.test(t) },
  { papel: "gerente", casa: (t) => /gerente|gerencia/.test(t) },
];

/**
 * Distribui as pessoas do CV pelos papéis da regra, pelo perfil do usuário (ex.: "Diretor de Vendas" →
 * diretorVendas; "Gerente Domma" → gerente) e, se faltar, pela descrição da regra. CP (coordenador do produto)
 * vira coordenador. O que não casar continua disponível no seletor da tela.
 */
export function atribuirPapeis(pessoas: PessoaCV[], papeisDaRegra: string[]): Record<string, PessoaCV[]> {
  const permitidos = new Set(papeisDaRegra);
  const resultado: Record<string, PessoaCV[]> = {};
  for (const p of pessoas) {
    // Corretor da reserva (CR): é o papel "corretor" quando a regra tem um (house); no imob a regra não o prevê e ele só
    // fica disponível no seletor da tela.
    if (p.para === "CR") {
      if (permitidos.has("corretor")) (resultado.corretor ??= []).push(p);
      continue;
    }
    // Outro corretor da reserva (CC): papel próprio, fora das regras da Domma.
    if (p.para === "CC") {
      (resultado.corretorExtra ??= []).push(p);
      continue;
    }
    const t = norm(`${p.perfil} ${p.descricao}`);
    const coordenador = REGRAS_DE_PAPEL[2];
    const regra = p.para === "CP" && !coordenador.casa(t) ? coordenador : REGRAS_DE_PAPEL.find((r) => permitidos.has(r.papel) && r.casa(t));
    if (!regra || !permitidos.has(regra.papel)) continue;
    (resultado[regra.papel] ??= []).push(p);
  }
  return resultado;
}

/** Converte uma pessoa do CV no formato do formulário (campos do CV e o valor da comissão dela). */
export function pessoaDoCV(p: PessoaCV): Pessoa {
  const valores: Record<string, string> = {
    nome: p.nome,
    documento: p.documento,
    banco: p.banco,
    agencia: p.agencia,
    conta: p.conta,
    pix: p.pix,
    titular: p.titular || p.nome,
  };
  const campos = Object.fromEntries(CAMPOS_PESSOA.map((c) => [c, { valor: valores[c] ?? "", origem: "cv" as const }]));
  return { ...campos, valorCvCentavos: p.valorCentavos, cv: { para: p.para, quem: p.quem } } as Pessoa;
}

/**
 * Valor da comissão do destinatário principal da OS segundo o CV: corretor (CR) quando o papel principal é o corretor,
 * imobiliária (IR, ou IC) quando é a imobiliária. Soma as regras atuais; null se o CV não tiver.
 */
export function valorPrincipalDoCV(comissoes: ReservaCV[] | null | undefined, papelPrincipal: string): number | null {
  const codigos = papelPrincipal === "imobiliaria" ? ["IR", "IC"] : papelPrincipal === "corretor" ? ["CR"] : [];
  if (codigos.length === 0) return null;
  const valores = (comissoes ?? [])
    .filter((l) => regraAtual(l) && codigos.includes(texto(l.para).toUpperCase()))
    .map((l) => centavosDoCV(l.valor))
    .filter((v): v is number => v !== null);
  return valores.length > 0 ? valores.reduce((s, v) => s + v, 0) : null;
}

const CHAVES_PESSOAIS = /(nome|documento|cpf|cnpj|email|e_mail|conta|agencia|pix|titular|favorecido|telefone|celular|cep|endereco|logradouro|usuario|cliente|corretor|imobiliaria|rg|cnh)/;

/**
 * Cópia dos dados do CV com os valores pessoais trocados por "«texto N»" (N = tamanho): mantém as chaves, os códigos
 * e os números (ids, valores) para mostrar a estrutura da resposta sem expor pessoas.
 */
export function mascararDados(dados: unknown, chave = ""): unknown {
  if (Array.isArray(dados)) return dados.map((d) => mascararDados(d, chave));
  if (dados && typeof dados === "object") {
    return Object.fromEntries(Object.entries(dados as Record<string, unknown>).map(([k, v]) => [k, mascararDados(v, k)]));
  }
  if (typeof dados === "string" && dados.length > 0 && CHAVES_PESSOAIS.test(chave.toLowerCase())) return `«texto ${dados.length}»`;
  return dados;
}
