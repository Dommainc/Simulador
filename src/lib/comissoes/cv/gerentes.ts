import type { ReservaCV } from "./mapear";
import type { PessoaCV } from "./pessoas";

/**
 * Gerente do corretor, pela gestão de times do CV (Painel Gestor › Gestão de Times).
 * O time guarda corretores e usuários administrativos (`usuarios[]`: idusuario, usuario, categoria, nivel). O gerente é o
 * usuário do time cujo perfil (em /usuarios_administrativos), categoria ou nível indica "gerente".
 */
export type TimeDoCorretor = {
  encontrado: boolean;
  /** A busca parou antes de abrir todos os times (limite de tempo ou de consultas do CV). */
  incompleto: boolean;
  time: { idtime: string; time: string } | null;
  usuarios: { idusuario: string; usuario: string; categoria: string; nivel: string }[];
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

const ehGerente = (t: string) => /gerente|gerencia/i.test(t.normalize("NFD").replace(/[̀-ͯ]/g, ""));

/** Lê a resposta crua da rota `timeDoCorretor` do proxy; null se não veio no formato esperado. */
export function lerTimeDoCorretor(consulta: unknown): TimeDoCorretor | null {
  if (!consulta || typeof consulta !== "object") return null;
  const c = consulta as Record<string, unknown>;
  if (typeof c.encontrado !== "boolean") return null;
  const t = c.time && typeof c.time === "object" ? (c.time as Record<string, unknown>) : null;
  const usuarios = Array.isArray(c.usuarios) ? (c.usuarios as Record<string, unknown>[]) : [];
  return {
    encontrado: c.encontrado,
    incompleto: c.incompleto === true,
    time: t ? { idtime: texto(t.idtime), time: texto(t.time) } : null,
    usuarios: usuarios.map((u) => ({ idusuario: texto(u.idusuario), usuario: texto(u.usuario), categoria: texto(u.categoria), nivel: texto(u.nivel) })),
  };
}

/**
 * Gerentes do time: usuários cujo perfil no cadastro de usuários administrativos (`perfis`, por idusuario), categoria ou
 * nível dizem "gerente". Na ordem em que o time os lista.
 */
export function gerentesDoTime(time: TimeDoCorretor, usuariosAdm: ReservaCV[] | null | undefined): { idusuario: string; usuario: string; perfil: string }[] {
  const perfis = new Map((usuariosAdm ?? []).map((u) => [texto(u.idusuario ?? u.referencia), texto(u.perfil)]));
  return time.usuarios
    .map((u) => ({ idusuario: u.idusuario, usuario: u.usuario, perfil: perfis.get(u.idusuario) ?? "", extra: `${u.categoria} ${u.nivel}` }))
    .filter((u) => u.idusuario && (ehGerente(u.perfil) || ehGerente(u.extra)))
    .map(({ idusuario, usuario, perfil }) => ({ idusuario, usuario, perfil }));
}

/** O gerente como pessoa da reserva (usuário administrativo, `para` UA); o perfil sempre diz "Gerente" para cair no papel certo. */
export function pessoaGerente(g: { idusuario: string; usuario: string; perfil: string }, time: string): PessoaCV {
  const perfil = ehGerente(g.perfil) ? g.perfil : `Gerente${time ? ` (${time})` : ""}`;
  return {
    chave: `UA|${g.idusuario}`,
    rotulo: `${g.usuario || "(sem nome no CV)"} — ${perfil}`,
    para: "UA",
    quem: g.idusuario,
    descricao: "",
    perfil,
    nome: g.usuario,
    documento: "",
    banco: "",
    agencia: "",
    conta: "",
    pix: "",
    titular: "",
    valorCentavos: null,
    percentual: null,
  };
}

const ehCoordenador = (t: string) => /coordenad|coordenacao/i.test(t.normalize("NFD").replace(/[̀-ͯ]/g, ""));

/** Coordenadores do time (perfil, categoria ou nível dizem "coordenador"), na ordem em que o time os lista. */
export function coordenadoresDoTime(time: TimeDoCorretor, usuariosAdm: ReservaCV[] | null | undefined): { idusuario: string; usuario: string; perfil: string }[] {
  const perfis = new Map((usuariosAdm ?? []).map((u) => [texto(u.idusuario ?? u.referencia), texto(u.perfil)]));
  return time.usuarios
    .map((u) => ({ idusuario: u.idusuario, usuario: u.usuario, perfil: perfis.get(u.idusuario) ?? "", extra: `${u.categoria} ${u.nivel}` }))
    .filter((u) => u.idusuario && (ehCoordenador(u.perfil) || ehCoordenador(u.extra)))
    .map(({ idusuario, usuario, perfil }) => ({ idusuario, usuario, perfil }));
}

/** O coordenador como pessoa da reserva (usuário administrativo, `para` UA); o perfil diz "Coordenador" para cair no papel certo. */
export function pessoaCoordenador(c: { idusuario: string; usuario: string; perfil: string }): PessoaCV {
  const perfil = ehCoordenador(c.perfil) ? c.perfil : "Coordenador";
  return { ...pessoaGerente({ idusuario: c.idusuario, usuario: c.usuario, perfil: "Gerente" }, ""), chave: `UA|${c.idusuario}`, rotulo: `${c.usuario || "(sem nome no CV)"} — ${perfil}`, perfil, descricao: "" };
}
