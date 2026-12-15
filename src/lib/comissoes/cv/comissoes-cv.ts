import type { DadosOS } from "@/lib/comissoes/os/tipos";
import { ENVIO_CV_PADRAO, type EnvioCV } from "@/lib/comissoes/config/definicoes";
import type { ReservaCV } from "./mapear";

/**
 * Comissões da OS no formato do CV (API v3 de comissões da reserva).
 *  - cada linha é uma pessoa (`para` + `quem`) com o valor que a REGRA Domma calcula (não o que já está no CV);
 *  - quem veio do CV traz o `para`/`quem` dele; quem foi digitado à mão não tem como ser gravado e fica em `semId`;
 *  - antes de enviar, compara com o que a reserva já tem no CV: só as linhas "novas" são criadas.
 */
export type LinhaCV = { papel: string; rotulo: string; nome: string; para: string; quem: string; valorCentavos: number };
export type SemIdCV = { papel: string; rotulo: string; nome: string; valorCentavos: number; motivo: string };
export type ComissaoNoCV = { id: number | null; para: string; quem: string; valorCentavos: number; descricao: string; formaPagamento: string };
export type Situacao = "nova" | "igual" | "diferente";
export type LinhaComparada = LinhaCV & { situacao: Situacao; noCv: ComissaoNoCV[] };

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** Primeiro `quem` das linhas atuais do CV cujo `para` está na lista. */
function quemDoCV(comissoes: ReservaCV[], codigos: string[]): string {
  const l = comissoes.find((x) => texto(x.ativo).toUpperCase() !== "N" && codigos.includes(texto(x.para).toUpperCase()) && texto(x.quem));
  return l ? texto(l.quem) : "";
}

/** Id do corretor ou da imobiliária que as linhas de comissão da reserva carregam. */
function idDasLinhas(comissoes: ReservaCV[], campo: "idcorretor" | "idimobiliaria"): string {
  const l = comissoes.find((x) => texto(x[campo]));
  return l ? texto(l[campo]) : "";
}

/** Linhas que a OS manda para o CV (valores da regra Domma) e as pessoas que não dá para identificar lá. */
export function linhasParaCV(dados: DadosOS, comissoesCV: ReservaCV[] = []): { linhas: LinhaCV[]; semId: SemIdCV[] } {
  const linhas: LinhaCV[] = [];
  const semId: SemIdCV[] = [];

  const papelP = dados.principal.papel;
  // Valor da regra Domma, ou o valor que a pessoa alterou à mão nesta OS.
  const valorP = dados.principal.editado ? dados.principal.valorCentavos : dados.principal.valorRegraCentavos;
  if (valorP > 0) {
    const pessoa = dados.principalPessoa;
    const nome = pessoa?.nome.valor ?? "";
    const para = pessoa?.cv?.para || (papelP === "imobiliaria" ? "IR" : papelP === "corretor" ? "CR" : "");
    const quem =
      pessoa?.cv?.quem ||
      (papelP === "imobiliaria" ? quemDoCV(comissoesCV, ["IR", "IC"]) || idDasLinhas(comissoesCV, "idimobiliaria") : papelP === "corretor" ? quemDoCV(comissoesCV, ["CR"]) || idDasLinhas(comissoesCV, "idcorretor") : "");
    if (para && quem) linhas.push({ papel: papelP, rotulo: dados.principal.rotulo, nome, para, quem, valorCentavos: valorP });
    else semId.push({ papel: papelP, rotulo: dados.principal.rotulo, nome, valorCentavos: valorP, motivo: "Não achei o código dele no CV." });
  }

  for (const b of dados.beneficiarios) {
    // Valor da regra Domma (ou o alterado à mão); quem o CV paga e a regra não prevê (valor 0, sem edição) já está lá e não é reenviado.
    const valor = b.editado ? b.valorCentavos : b.valorRegraCentavos;
    if (valor <= 0) continue;
    if (b.cv?.para && b.cv.quem) {
      linhas.push({ papel: b.papel, rotulo: b.rotulo, nome: b.nome.valor, para: b.cv.para, quem: b.cv.quem, valorCentavos: valor });
    } else {
      semId.push({ papel: b.papel, rotulo: b.rotulo, nome: b.nome.valor, valorCentavos: valor, motivo: "Pessoa informada à mão: não tem código no CV." });
    }
  }
  return { linhas, semId };
}

/** Comissões da reserva a partir da resposta do proxy (GET /api/v3/comercial/reservas/{id}/comissoes). */
export function lerComissoesDaResposta(resposta: unknown): ComissaoNoCV[] {
  const lista = (resposta as { comissoes?: { data?: unknown } } | null)?.comissoes?.data;
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => ({
      id: Number.isFinite(Number(c.id)) && c.id !== null && c.id !== "" ? Number(c.id) : null,
      para: texto(c.para).toUpperCase(),
      quem: texto(c.quem),
      valorCentavos: Math.round(Number(c.valor) * 100) || 0,
      descricao: texto(c.descricao),
      formaPagamento: texto(c.formaPagamento),
    }));
}

/** Para cada linha: não existe no CV (nova), já existe com o mesmo valor (igual) ou existe com outro valor (diferente). */
export function compararComCV(linhas: LinhaCV[], existentes: ComissaoNoCV[]): LinhaComparada[] {
  return linhas.map((l) => {
    const noCv = existentes.filter((e) => e.para === l.para && e.quem === l.quem);
    if (noCv.length === 0) return { ...l, situacao: "nova" as const, noCv };
    const soma = noCv.reduce((s, e) => s + e.valorCentavos, 0);
    return { ...l, situacao: Math.abs(soma - l.valorCentavos) <= 1 ? ("igual" as const) : ("diferente" as const), noCv };
  });
}

/** Como o formulário "Adicionar Regra" do CV chama cada valor de `para` (API v3). */
export const ROTULO_PARA: Record<string, string> = {
  CP: "Coordenador do Produto",
  CC: "Corretor",
  CR: "Corretor (Reserva)",
  GC: "Gestor do Corretor",
  IC: "Imobiliária",
  CO: "Imobiliária (Coordenação)",
  IR: "Imobiliária (Reserva)",
  UA: "Usuário Administrativo",
  UI: "Usuário Imobiliária",
};

/**
 * Valores iniciais de toda comissão enviada ao CV (definidos pela Domma): Tipo = Comissão · Tipo de valor = Valor ·
 * Pagamento por = Valor do contrato · Calcular com juros = Não · Enviar para pagadoria = Não · Forma de pagamento = Pix (PI12) ·
 * Paga pela condição da reserva = Sim · Retirar do subtotal = Sim (campo `contrato`) · Indexador (Sienge) = Real (1) ·
 * Enviar ao ERP = Não (os títulos vão ao Sienge pelo Domma Pay).
 * Estes são só os padrões: os valores em uso ficam na tela Configurações (aba CV) e chegam a `payloadDaLinha`.
 */
export const PADRAO_CV: EnvioCV = ENVIO_CV_PADRAO;

export type OpcoesEnvio = { tipo: "comissao" | "premio"; descricao: string };

/** Corpo do POST /api/v3/comercial/reservas/{id}/comissoes para uma linha (valor em reais). */
export function payloadDaLinha(l: LinhaCV, op: OpcoesEnvio, padrao: EnvioCV = PADRAO_CV): Record<string, unknown> {
  return {
    comissaoTipo: op.tipo === "premio" ? "P" : "C",
    ...padrao,
    para: l.para,
    quem: l.quem,
    // O CV exige um decimal: valor inteiro (ex.: 648) vai como "648.00", com duas casas.
    valor: Number.isInteger(l.valorCentavos / 100) ? (l.valorCentavos / 100).toFixed(2) : l.valorCentavos / 100,
    descricao: op.descricao,
  };
}

export type ResultadoCriacao = { ok: boolean; status: number; id: number | null; mensagem: string };

/** Interpreta a resposta do proxy à criação: { status: <HTTP do CV>, resposta: <corpo do CV> }. */
export function resultadoDaCriacao(resposta: unknown): ResultadoCriacao {
  const r = resposta as { status?: number; resposta?: { message?: string; data?: { id?: unknown } } } | null;
  const status = Number(r?.status ?? 0);
  const corpo = r?.resposta;
  if (status >= 200 && status < 300) {
    const id = Number(corpo?.data?.id);
    return { ok: true, status, id: Number.isFinite(id) && id > 0 ? id : null, mensagem: "Criada no CV." };
  }
  if (status === 403) {
    return {
      ok: false,
      status,
      id: null,
      mensagem: "O CV não permitiu criar a comissão (403): o usuário da integração precisa da permissão de cadastrar comissões na reserva. Fale com o suporte do CV.",
    };
  }
  if (status === 409) return { ok: false, status, id: null, mensagem: corpo?.message ?? "Já existe comissão para esta pessoa nesta reserva." };
  return { ok: false, status, id: null, mensagem: corpo?.message ?? `O CV recusou (HTTP ${status || "sem resposta"}).` };
}
