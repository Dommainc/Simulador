import type { LinhaRegraTabela, LinhaRegraPapel } from "@/lib/comissoes/tiposBanco";
import type { BasePapel, Canal, Regra, TipoRegra } from "@/lib/comissoes/motor/tipos";
import { rotuloPapel } from "./papeis";

export type LinhaRegra = LinhaRegraTabela & { regra_papeis: LinhaRegraPapel[] };

/** Converte a linha do banco (com papéis aninhados) no formato do motor. */
export function deLinha(linha: LinhaRegra): Regra {
  return {
    id: linha.id,
    nome: linha.nome,
    tipo: linha.tipo as TipoRegra,
    canal: linha.canal as Canal,
    variante: linha.variante,
    empreendimentoChave: linha.empreendimento_chave,
    vigenciaInicio: linha.vigencia_inicio,
    vigenciaFim: linha.vigencia_fim,
    dommaMinimoCentavos: linha.domma_minimo_centavos,
    ativa: linha.ativa,
    enviarSienge: linha.enviar_sienge ?? false,
    diaPagamento: linha.dia_pagamento ?? null,
    papeis: [...linha.regra_papeis]
      .sort((a, b) => a.ordem_antecipacao - b.ordem_antecipacao || a.papel.localeCompare(b.papel))
      .map((p) => ({
        papel: p.papel,
        base: p.base as BasePapel,
        percentual: Number(p.percentual),
        valorFixoCentavos: p.valor_fixo_centavos ?? undefined,
        ...(p.beneficiario_id ? { beneficiarioId: p.beneficiario_id } : {}),
        pctAntecipacao: Number(p.pct_antecipacao),
        ordemAntecipacao: p.ordem_antecipacao,
      })),
  };
}

/** Formato aceito pela função salvar_regra do banco. */
export function paraSalvar(regra: Omit<Regra, "id"> & { id?: string }) {
  return {
    p_regra: {
      id: regra.id ?? null,
      nome: regra.nome,
      tipo: regra.tipo,
      canal: regra.canal,
      variante: regra.variante || null,
      empreendimento_chave: regra.empreendimentoChave || null,
      vigencia_inicio: regra.vigenciaInicio,
      vigencia_fim: regra.vigenciaFim || null,
      domma_minimo_centavos: regra.dommaMinimoCentavos,
      ativa: regra.ativa,
    },
    p_papeis: regra.papeis.map((p) => ({
      papel: p.papel,
      base: p.base,
      percentual: p.base === "fixo" ? 0 : p.percentual,
      valor_fixo_centavos: p.base === "fixo" ? (p.valorFixoCentavos ?? 0) : null,
      beneficiario_id: p.beneficiarioId || null,
      pct_antecipacao: p.pctAntecipacao,
      ordem_antecipacao: p.ordemAntecipacao,
    })),
  };
}

export type FiltroVigencia = {
  tipo: TipoRegra;
  canal?: Canal;
  empreendimentoChave?: string | null;
  /** AAAA-MM-DD */
  data: string;
};

function vigenteEm(r: Regra, data: string): boolean {
  return r.vigenciaInicio <= data && (r.vigenciaFim === null || data <= r.vigenciaFim);
}

/**
 * Regras ativas e vigentes para o caso. Se houver regra específica do empreendimento,
 * ela vence as regras gerais ("todos"). Mais de uma candidata = variantes; a tela pede a escolha.
 */
export function regrasCandidatas(regras: Regra[], f: FiltroVigencia): Regra[] {
  const base = regras.filter(
    (r) => r.ativa && r.tipo === f.tipo && (!f.canal || r.canal === f.canal) && vigenteEm(r, f.data),
  );
  const especificas = f.empreendimentoChave
    ? base.filter((r) => r.empreendimentoChave === f.empreendimentoChave)
    : [];
  const escolhidas = especificas.length > 0 ? especificas : base.filter((r) => r.empreendimentoChave === null);
  return escolhidas.sort(
    (a, b) => a.canal.localeCompare(b.canal) || (a.variante ?? "").localeCompare(b.variante ?? "", "pt-BR"),
  );
}

const PCT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });

/** Soma dos percentuais da regra (papéis de valor fixo ficam de fora), em pontos percentuais. */
export const totalTaxas = (regra: Regra): number => regra.papeis.reduce((s, p) => (p.base === "fixo" ? s : s + p.percentual), 0);

/** "3,95%" */
export const formatarPct = (n: number): string => `${PCT.format(Math.round(n * 10000) / 10000)}%`;

/**
 * Regra que combina com a imobiliária da venda (vinda do CV): a variante cujo nome aparece no nome da imobiliária
 * (ex.: "Patrimóvel"). Só olha as regras IMOB. Nenhuma regra é padrão: sem nome que combine, a pessoa escolhe.
 */
export function sugerirRegraPorImobiliaria(candidatas: Regra[], imobiliaria: string): Regra | undefined {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const nome = norm(imobiliaria);
  if (!nome) return undefined;
  return candidatas.find((r) => {
    if (r.canal !== "imob" || !r.variante) return false;
    const v = norm(r.variante);
    return v !== "" && v !== "padrao" && nome.includes(v);
  });
}

/** "4,2% Imobiliária + 0,5% Viabilizador" */
export function resumoTaxas(regra: Regra): string {
  return regra.papeis
    .map((p) =>
      p.base === "fixo"
        ? `${((p.valorFixoCentavos ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} ${rotuloPapel(p.papel)}`
        : `${PCT.format(p.percentual)}% ${rotuloPapel(p.papel)}${p.base === "unidade" ? " (s/ unidade)" : ""}`,
    )
    .join(" + ");
}

/** Mensagem legível para erros do banco ao salvar regras. */
export function mensagemDeErro(erro: unknown): string {
  const e = erro as { code?: string; message?: string } | null;
  switch (e?.code) {
    case "23P01":
      return "Já existe uma regra ativa com o mesmo tipo, canal, variante e empreendimento num período que se sobrepõe a este.";
    case "42501":
      return "Apenas administradores podem alterar regras e configurações.";
    case "23503":
      return "Esta regra já foi usada em uma OS, então fica no histórico. Desative-a para não usar mais.";
    case "23514":
      return "Algum valor está fora do permitido (ex.: data final antes da inicial ou valor fixo vazio).";
    default:
      return e?.message ?? "Não foi possível salvar.";
  }
}
