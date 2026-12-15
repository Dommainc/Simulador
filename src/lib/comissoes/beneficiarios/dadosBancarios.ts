import { buscarNoCV, ErroCV } from "@/lib/comissoes/cv/cliente";
import { dadosDeCorretor, dadosDeImobiliaria, dadosDeUsuarioAdm, type DadosPagamento } from "@/lib/comissoes/cv/cadastros";
import { gravarDadosBancarios, type Beneficiario } from "./repositorio";

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;
/** Ordem da consulta: quem recebe nas OS primeiro (imobiliárias e corretores); a equipe da Domma por último. */
const ORDEM: Record<string, number> = { imobiliaria: 0, corretor: 1, usuario: 2 };

/**
 * Quem ainda precisa de consulta: sem dados bancários no cadastro e não consultado na última semana (quem o CV não tem
 * não é consultado de novo a cada vez). Fixos ficam de fora: não existem no CV.
 */
export function semDadosBancarios(lista: Beneficiario[], agora = Date.now()): Beneficiario[] {
  return lista
    // Usuário administrativo sem CPF também entra: o CPF vem da consulta individual, e o Sienge precisa dele para achar o credor.
    .filter((b) => b.ativo && b.tipo !== "fixo" && ((!b.conta && !b.banco) || (b.tipo === "usuario" && !b.documento)) && !(b.banco_consultado_em && agora - new Date(b.banco_consultado_em).getTime() < SETE_DIAS_MS))
    .sort((a, b) => (ORDEM[a.tipo] ?? 9) - (ORDEM[b.tipo] ?? 9) || a.nome.localeCompare(b.nome));
}

export type ResultadoBancario = {
  consultados: number;
  atualizados: number;
  semDados: number;
  erros: number;
  interrompido: boolean;
  /** Só os NOMES dos campos (nunca os valores) das primeiras respostas sem dados, para entender o formato do CV. */
  formatos: string[];
  /** Mensagem do primeiro erro de consulta, se houve. */
  primeiroErro: string;
};

/** Nomes dos campos de uma resposta (até 3 níveis), sem os valores: ex. "corretor[nome, documento, informacoes_bancarias[banco]]". */
export function nomesDosCampos(v: unknown, nivel = 0): string {
  if (Array.isArray(v)) return `[${v.length > 0 ? nomesDosCampos(v[0], nivel + 1) : ""}]`;
  if (!v || typeof v !== "object" || nivel > 3) return "";
  return Object.entries(v as Record<string, unknown>)
    .map(([k, x]) => (x && typeof x === "object" ? `${k}${nomesDosCampos(x, nivel + 1)}` : k))
    .join(", ");
}

type Opcoes = {
  aoProgredir?: (feitos: number, total: number, nome: string) => void;
  /** Chamada a cada pessoa: devolve true para parar. */
  parar?: () => boolean;
  /** Pausa entre consultas: o CV aceita cerca de 20 por minuto; 4 s entre consultas deixa folga para o resto do sistema. */
  pausaMs?: number;
  busca?: typeof buscarNoCV;
};

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Consulta, uma pessoa por vez, o cadastro individual do CV (que traz banco, agência e conta) e grava no beneficiário. */
export async function completarDadosBancarios(pendentes: Beneficiario[], { aoProgredir = () => {}, parar = () => false, pausaMs = 4000, busca = buscarNoCV }: Opcoes = {}): Promise<ResultadoBancario> {
  const r: ResultadoBancario = { consultados: 0, atualizados: 0, semDados: 0, erros: 0, interrompido: false, formatos: [], primeiroErro: "" };
  for (const [i, b] of pendentes.entries()) {
    if (parar()) {
      r.interrompido = true;
      break;
    }
    aoProgredir(i, pendentes.length, b.nome);
    try {
      let dados: DadosPagamento | null = null;
      let consulta: unknown = null;
      if (b.tipo === "corretor") {
        consulta = (await busca("corretorCadastro", [], undefined, { parametros: { id: b.id_cv ?? "" } })).consulta;
        dados = dadosDeCorretor(consulta);
      } else if (b.tipo === "usuario") {
        consulta = (await busca("usuarioAdmCadastro", [], undefined, { parametros: { idusuario_cv: b.id_cv ?? "" } })).consulta;
        dados = dadosDeUsuarioAdm(consulta);
      } else {
        consulta = (await busca("imobiliariaCadastro", [], undefined, { parametros: { nome: b.nome } })).consulta;
        dados = dadosDeImobiliaria(consulta, b.nome);
      }
      r.consultados++;
      if (dados && (dados.conta || dados.banco || dados.agencia)) {
        await gravarDadosBancarios(b.id, { documento: b.documento ? "" : dados.documento, banco: dados.banco, agencia: dados.agencia, conta: dados.conta, titular: dados.titular });
        r.atualizados++;
      } else {
        r.semDados++;
        if (r.formatos.length < 3) r.formatos.push(`${b.tipo}: ${consulta === null || consulta === undefined ? "resposta vazia (não encontrado)" : nomesDosCampos(consulta) || "sem campos"}`);
        // Marca como consultado mesmo sem dados, para não repetir a consulta toda vez.
        await gravarDadosBancarios(b.id, {});
      }
    } catch (e) {
      r.erros++;
      if (!r.primeiroErro) r.primeiroErro = e instanceof Error ? e.message : String(e);
      // Credenciais ou configuração do CV com problema: não adianta insistir nos próximos.
      if (e instanceof ErroCV && ["cv_nao_configurado", "cv_credenciais", "cv_endereco", "cv_segredo_invalido", "nao_autorizado"].includes(e.codigo)) throw e;
    }
    if (pausaMs > 0 && i < pendentes.length - 1) await dormir(pausaMs);
  }
  return r;
}
