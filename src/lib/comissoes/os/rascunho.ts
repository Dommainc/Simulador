import type { ReservaCV, SerieCV } from "@/lib/comissoes/cv/mapear";
import type { PessoaCV } from "@/lib/comissoes/cv/pessoas";
import type { FormularioOS } from "./formulario";

/**
 * Rascunho da OS em andamento, guardado no navegador (localStorage) a cada alteração: sair da página ou recarregar
 * não perde o que foi preenchido. Um rascunho por usuário; some ao gerar a OS ou ao descartar.
 */

/** Resumo da última busca no CV mostrado na tela (para a tela voltar igual). */
export type ResumoBusca = { idreserva: string; avisos: string[]; faltando: number; series: SerieCV[]; regras: number; pessoas: number };

export type EstadoBusca = {
  modo: "reserva" | "unidade";
  idreserva: string;
  empreendimento: string;
  bloco: string;
  unidade: string;
  ok: ResumoBusca | null;
  /** JSON já com os dados pessoais ocultos. */
  brutos: string | null;
};

export type Rascunho = {
  v: 1;
  salvoEm: number;
  f: FormularioOS;
  doCV: { cv: string[]; calculados: string[] };
  pessoasCV: PessoaCV[];
  comissoesCV: ReservaCV[];
  usarValoresCV: boolean;
  busca: EstadoBusca | null;
};

const VALIDADE_MS = 14 * 24 * 60 * 60 * 1000;

const chave = (email: string) => `dommapay:rascunho-os:v1:${email.trim().toLowerCase()}`;

const preenchido = (t: string) => t.trim() !== "";

/** O formulário tem algo digitado/carregado? (um formulário em branco não vale ser guardado.) */
export function temConteudo(f: FormularioOS): boolean {
  return (
    [f.empreendimento, f.bloco, f.unidade, f.cliente, f.imobiliaria, f.corretor, f.valorUnidade, f.desconto, f.valorVenda, f.valorAto, f.razaoSocial, f.cnpj, f.endereco].some(preenchido) ||
    Object.values(f.pessoas).some((lista) => lista.length > 0)
  );
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function lerRascunho(email: string, agora = Date.now()): Rascunho | null {
  if (!email) return null;
  try {
    const bruto = localStorage.getItem(chave(email));
    if (!bruto) return null;
    const r = JSON.parse(bruto) as Partial<Rascunho>;
    if (r.v !== 1 || !ehObjeto(r.f) || typeof r.f.tipo !== "string" || !ehObjeto(r.f.pessoas)) return null;
    if (typeof r.salvoEm !== "number" || agora - r.salvoEm > VALIDADE_MS) return null;
    return {
      v: 1,
      salvoEm: r.salvoEm,
      // Rascunhos antigos não tinham a lista de papéis excluídos nem os valores editados.
      f: {
        ...(r.f as unknown as FormularioOS),
        excluidos: Array.isArray(r.f.excluidos) ? (r.f.excluidos as string[]) : [],
        valoresEditados: ehObjeto(r.f.valoresEditados) ? (r.f.valoresEditados as Record<string, number>) : {},
      },
      doCV: { cv: Array.isArray(r.doCV?.cv) ? r.doCV.cv : [], calculados: Array.isArray(r.doCV?.calculados) ? r.doCV.calculados : [] },
      pessoasCV: Array.isArray(r.pessoasCV) ? r.pessoasCV : [],
      comissoesCV: Array.isArray(r.comissoesCV) ? r.comissoesCV : [],
      usarValoresCV: r.usarValoresCV !== false,
      busca: ehObjeto(r.busca) ? (r.busca as unknown as EstadoBusca) : null,
    };
  } catch {
    return null; // armazenamento bloqueado ou conteúdo corrompido: começa em branco
  }
}

export function salvarRascunho(email: string, rascunho: Rascunho): void {
  if (!email) return;
  try {
    localStorage.setItem(chave(email), JSON.stringify(rascunho));
  } catch {
    /* sem espaço ou armazenamento bloqueado: a tela segue funcionando, só não guarda */
  }
}

export function limparRascunho(email: string): void {
  if (!email) return;
  try {
    localStorage.removeItem(chave(email));
  } catch {
    /* ignorar */
  }
}
