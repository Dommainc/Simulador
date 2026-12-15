import type { BasePapel, Canal, Regra, TipoRegra } from "@/lib/comissoes/motor/tipos";
import { rotuloPapel } from "./papeis";

/** Estado do formulário de regra: números como texto no formato brasileiro ("4,2", "2.000,00"). */
export type RascunhoPapel = {
  chave: string;
  papel: string;
  base: BasePapel;
  taxa: string;
  valorFixo: string;
  antecipacao: string;
  ordem: string;
  /** Beneficiário fixo vinculado ("" = nenhum). */
  beneficiarioId?: string;
};

export type Rascunho = {
  id?: string;
  nome: string;
  tipo: TipoRegra;
  canal: Canal;
  variante: string;
  empreendimento: string;
  inicio: string;
  fim: string;
  /** Vazio = sem antecipação e sem parte Domma. */
  dommaMinimo: string;
  ativa: boolean;
  /** Texto do campo: "" = sem dia próprio (usa o geral). */
  diaPagamento?: string;
  enviarSienge?: boolean;
  papeis: RascunhoPapel[];
};

let seq = 0;
export const novaChave = () => `p${++seq}`;

/** "2.000,50" → 2000.5; "" → null; texto inválido → NaN. */
export function lerNumeroBR(texto: string): number | null {
  const t = texto.trim().replace(/^R\$\s*/, "");
  if (t === "") return null;
  if (!/^-?[\d.]*,?\d*$/.test(t)) return NaN;
  return Number(t.replace(/\./g, "").replace(",", "."));
}

const NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const DINHEIRO = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function escreverNumeroBR(n: number): string {
  return NUM.format(n);
}

export function escreverDinheiroBR(centavos: number): string {
  return DINHEIRO.format(centavos / 100);
}

export function rascunhoVazio(tipo: TipoRegra): Rascunho {
  const hoje = new Date().toISOString().slice(0, 10);
  return {
    nome: "",
    tipo,
    canal: "imob",
    variante: "",
    empreendimento: "",
    inicio: hoje,
    fim: "",
    dommaMinimo: tipo === "comissao" ? "2.000,00" : "",
    ativa: true,
    papeis: [
      { chave: novaChave(), papel: tipo === "comissao" ? "imobiliaria" : "corretor", base: tipo === "comissao" ? "venda" : "fixo", taxa: "", valorFixo: "", antecipacao: "0", ordem: "0" },
    ],
  };
}

export function paraRascunho(r: Regra): Rascunho {
  return {
    id: r.id,
    nome: r.nome,
    tipo: r.tipo,
    canal: r.canal,
    variante: r.variante ?? "",
    empreendimento: r.empreendimentoChave ?? "",
    inicio: r.vigenciaInicio,
    fim: r.vigenciaFim ?? "",
    dommaMinimo: r.dommaMinimoCentavos === null ? "" : escreverDinheiroBR(r.dommaMinimoCentavos),
    ativa: r.ativa,
    enviarSienge: r.enviarSienge ?? false,
    diaPagamento: r.diaPagamento == null ? "" : String(r.diaPagamento),
    papeis: r.papeis.map((p) => ({
      chave: novaChave(),
      papel: p.papel,
      base: p.base,
      taxa: p.base === "fixo" ? "" : escreverNumeroBR(p.percentual),
      valorFixo: p.base === "fixo" ? escreverDinheiroBR(p.valorFixoCentavos ?? 0) : "",
      antecipacao: escreverNumeroBR(p.pctAntecipacao),
      ordem: String(p.ordemAntecipacao),
      beneficiarioId: p.beneficiarioId ?? "",
    })),
  };
}

/** `regra` só vem preenchida quando `ok` (o projeto não usa strictNullChecks, então não é uma união). */
export type ResultadoRascunho = { ok: boolean; regra: (Omit<Regra, "id"> & { id?: string }) | null; erros: string[] };

/** Valida o formulário e converte para o formato do motor. */
export function deRascunho(r: Rascunho): ResultadoRascunho {
  const erros: string[] = [];

  if (!r.nome.trim()) erros.push("Dê um nome à regra.");
  if (!r.inicio) erros.push("Informe o início da vigência.");
  if (r.fim && r.inicio && r.fim < r.inicio) erros.push("O fim da vigência é anterior ao início.");

  const minimo = lerNumeroBR(r.dommaMinimo);
  if (minimo !== null && (Number.isNaN(minimo) || minimo < 0)) erros.push("Mínimo Domma inválido.");

  if (r.papeis.length === 0) erros.push("Adicione pelo menos um papel.");

  let somaAntecipacao = 0;
  const papeis = r.papeis.map((p) => {
    const nome = rotuloPapel(p.papel);
    if (!p.papel.trim()) erros.push("Há um papel sem nome.");

    const taxa = lerNumeroBR(p.taxa);
    const fixo = lerNumeroBR(p.valorFixo);
    const antecipacao = lerNumeroBR(p.antecipacao) ?? 0;
    const ordem = Number(p.ordem || "0");

    if (p.base === "fixo") {
      if (fixo === null || Number.isNaN(fixo) || fixo <= 0) erros.push(`${nome}: informe o valor fixo.`);
    } else if (taxa === null || Number.isNaN(taxa) || taxa <= 0 || taxa > 100) {
      erros.push(`${nome}: informe uma taxa entre 0 e 100%.`);
    }
    if (Number.isNaN(antecipacao) || antecipacao < 0 || antecipacao > 100) erros.push(`${nome}: antecipação entre 0 e 100%.`);
    if (!Number.isInteger(ordem) || ordem < 0) erros.push(`${nome}: ordem deve ser um número inteiro.`);
    somaAntecipacao += Number.isNaN(antecipacao) ? 0 : antecipacao;

    return {
      papel: p.papel.trim(),
      base: p.base,
      percentual: p.base === "fixo" ? 0 : (taxa ?? 0),
      valorFixoCentavos: p.base === "fixo" ? Math.round((fixo ?? 0) * 100) : undefined,
      pctAntecipacao: antecipacao,
      ordemAntecipacao: ordem,
    };
  });

  if (minimo === null && somaAntecipacao > 0) erros.push("Sem mínimo Domma não há antecipação: zere as antecipações ou informe o mínimo.");
  const diaTexto = (r.diaPagamento ?? "").trim();
  if (diaTexto !== "" && diaPagamentoValido(diaTexto) === null) erros.push("O dia do pagamento deve ser um número de 1 a 28 (ou ficar vazio).");
  if (somaAntecipacao > 100) erros.push(`As antecipações somam ${escreverNumeroBR(somaAntecipacao)}%; o máximo é 100%.`);

  if (erros.length > 0) return { ok: false, regra: null, erros: [...new Set(erros)] };

  return {
    ok: true,
    erros: [],
    regra: {
      id: r.id,
      nome: r.nome.trim(),
      tipo: r.tipo,
      canal: r.canal,
      variante: r.variante.trim() || null,
      empreendimentoChave: r.empreendimento.trim() || null,
      vigenciaInicio: r.inicio,
      vigenciaFim: r.fim || null,
      dommaMinimoCentavos: minimo === null ? null : Math.round(minimo * 100),
      ativa: r.ativa,
      enviarSienge: r.enviarSienge ?? false,
      diaPagamento: diaPagamentoValido(r.diaPagamento ?? ""),
      papeis: papeis.map((x, i) => (r.papeis[i]?.beneficiarioId ? { ...x, beneficiarioId: r.papeis[i].beneficiarioId } : x)),
    },
  };
}

/** Dia do pagamento digitado: vazio = null (usa o geral); 1 a 28 = número; qualquer outra coisa = null (a validação do formulário avisa). */
export function diaPagamentoValido(texto: string): number | null {
  const t = texto.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 1 && n <= 28 ? n : null;
}
