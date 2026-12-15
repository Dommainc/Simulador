/**
 * Alçadas de aprovação da comissão, em ordem: gerente do corretor → líder do backoffice → administrador (Gabriel).
 * Cada OS passa pelas três; só venda aprovada nas três entra no título a pagar. Puro (só importa tipos), porque o
 * servidor local também usa para conferir quem pode decidir.
 */
import type { DadosOS } from "../os/tipos";

export type Nivel = 1 | 2 | 3;

export const NIVEIS: { nivel: Nivel; rotulo: string; curto: string }[] = [
  { nivel: 1, rotulo: "Gerente do corretor", curto: "Gerente" },
  { nivel: 2, rotulo: "Líder do backoffice", curto: "Backoffice" },
  { nivel: 3, rotulo: "Administrador (Gabriel)", curto: "Gabriel" },
];

export const rotuloDoNivel = (n: Nivel) => NIVEIS.find((x) => x.nivel === n)!.rotulo;

/** Onde fica o e-mail de quem aprova os níveis 2 e 3 (o nível 1 sai do gerente da própria OS). */
export const CHAVE_APROVADOR_BACKOFFICE = "aprovador_backoffice_email";
export const CHAVE_APROVADOR_ADMIN = "aprovador_admin_email";
export type Aprovadores = { backoffice: string; admin: string };

export type Decisao = {
  os_id: string;
  nivel: Nivel;
  decisao: "aprovada" | "reprovada";
  motivo: string | null;
  nome: string;
  email: string;
  criado_em: string;
};

export type Estado =
  | { situacao: "aguardando"; nivel: Nivel }
  | { situacao: "aprovada" }
  | { situacao: "reprovada"; nivel: Nivel; motivo: string; nome: string };

/** Uma reprovação encerra; senão, vale o primeiro nível que ainda não aprovou. */
export function estadoDaAprovacao(decisoes: Decisao[]): Estado {
  const nao = decisoes.find((d) => d.decisao === "reprovada");
  if (nao) return { situacao: "reprovada", nivel: nao.nivel, motivo: nao.motivo ?? "", nome: nao.nome };
  const falta = NIVEIS.find((n) => !decisoes.some((d) => d.nivel === n.nivel && d.decisao === "aprovada"));
  return falta ? { situacao: "aguardando", nivel: falta.nivel } : { situacao: "aprovada" };
}

const normalizado = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** O gerente que recebe nesta OS é quem aprova o primeiro nível. */
export function gerenteDaOS(os: DadosOS): string | null {
  const lista = os.beneficiarios ?? [];
  const g = lista.find((b) => b.papel === "gerente") ?? lista.find((b) => b.papel === "gerenciaDomma");
  return g?.nome?.valor?.trim() || null;
}

function idDoCorretorNoCV(os: DadosOS): string | null {
  const corretor = os.principal?.papel === "corretor" ? os.principalPessoa : os.beneficiarios?.find((b) => b.papel === "corretor");
  return corretor?.cv?.quem ? String(corretor.cv.quem) : null;
}

export type Aprovador = {
  nome: string;
  email: string;
  /** Quem configura o módulo (administrador). */
  admin: boolean;
  /** Ids no CV dos corretores do time desta pessoa, quando ela é gerente de time. */
  corretoresDoTime: string[];
};

/**
 * Esta pessoa pode decidir este nível desta OS? No modo de teste o administrador decide qualquer nível, para dar para
 * testar o caminho inteiro sozinho.
 */
export function podeDecidir(quem: Aprovador, nivel: Nivel, os: DadosOS, aprovadores: Aprovadores, emTeste: boolean): boolean {
  if (emTeste && quem.admin) return true;
  if (nivel === 1) {
    const gerente = gerenteDaOS(os);
    if (!gerente) return quem.admin; // OS sem gerente: o administrador aprova no lugar
    if (quem.nome && normalizado(quem.nome) === normalizado(gerente)) return true;
    const corretor = idDoCorretorNoCV(os);
    return !!corretor && quem.corretoresDoTime.includes(corretor);
  }
  const esperado = (nivel === 2 ? aprovadores.backoffice : aprovadores.admin).trim().toLowerCase();
  return !!esperado && esperado === quem.email.trim().toLowerCase();
}

export type ItemAprovacao = {
  osId: string;
  numero: string;
  criadoEm: string;
  cliente: string;
  empreendimento: string;
  unidade: string;
  corretor: string;
  gerente: string | null;
  totalCentavos: number;
  beneficiarios: { nome: string; rotulo: string; valorCentavos: number }[];
  decisoes: Decisao[];
  estado: Estado;
  possoDecidir: boolean;
};

export type PainelAprovacoes = {
  emTeste: boolean;
  podeConfigurar: boolean;
  aprovadores: Aprovadores;
  itens: ItemAprovacao[];
};
