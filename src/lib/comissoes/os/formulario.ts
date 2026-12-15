import type { Canal, TipoRegra } from "@/lib/comissoes/motor/tipos";
import type { Configuracoes } from "@/lib/comissoes/regras/repositorio";
import type { EntradaOS } from "./montar";
import { normalizar } from "./chave";
import type { AjusteBeneficiario, Campo, Pessoa } from "./tipos";
import type { Regra } from "@/lib/comissoes/motor/tipos";

/** Estado da tela de OS no modo manual (fase 2). Valores em reais como texto "352.000,00". */
export type FormularioOS = {
  tipo: TipoRegra;
  canal: Canal;
  empreendimento: string;
  bloco: string;
  unidade: string;
  cliente: string;
  imobiliaria: string;
  corretor: string;
  valorUnidade: string;
  desconto: string;
  valorVenda: string;
  /** O valor de venda veio da soma das séries de pagamento do CV (não é mais "avaliação − bônus"). */
  vendaPorSeries?: boolean;
  valorAto: string;
  dataVenda: string;
  razaoSocial: string;
  cnpj: string;
  endereco: string;
  regraId: string;
  /** Pessoas por papel, como em EntradaOS. */
  pessoas: Record<string, Pessoa[]>;
  /** Papéis da regra que a pessoa tirou desta OS (a comissão deles não entra no cálculo nem no PDF). */
  excluidos: string[];
  /** Valores de comissão alterados à mão, em centavos, por `papel:índice` (ver `chaveValor`). */
  valoresEditados: Record<string, number>;};

export function formularioVazio(tipo: TipoRegra): FormularioOS {
  const hoje = new Date().toISOString().slice(0, 10);
  return {
    tipo,
    canal: "imob",
    empreendimento: "",
    bloco: "",
    unidade: "",
    cliente: "",
    imobiliaria: "",
    corretor: "",
    valorUnidade: "",
    desconto: "",
    valorVenda: "",
    valorAto: "",
    dataVenda: hoje,
    razaoSocial: "",
    cnpj: "",
    endereco: "",
    regraId: "",
    pessoas: {},
    excluidos: [],
    valoresEditados: {},
  };
}

/** Máscara de dinheiro: só dígitos, interpretados como centavos ("35200000" → "352.000,00"). */
export function mascaraDinheiro(digitado: string): string {
  const digitos = digitado.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (!digitos) return "";
  return (Number(digitos) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "352.000,00" → 35200000; vazio → 0. */
export function centavosDe(texto: string): number {
  const digitos = texto.replace(/\D/g, "");
  return digitos ? Number(digitos) : 0;
}

/** Centavos → "352.000,00", como o campo de dinheiro mostra. */
export const centavosParaCampo = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Valor de venda calculado (campo só de leitura)? Com a reserva do CV, é a soma das séries de pagamento; sem ela, quando há
 * valor de avaliação: avaliação − bônus. Sem nenhum dos dois, vale o valor de venda digitado.
 */
export const vendaEhCalculada = (f: Pick<FormularioOS, "valorUnidade" | "vendaPorSeries">) => f.vendaPorSeries === true || centavosDe(f.valorUnidade) > 0;

/** Valor de venda (valor do contrato) em centavos: soma das séries do CV; senão avaliação − bônus; senão o que foi digitado. */
export function valorVendaCentavos(f: Pick<FormularioOS, "valorUnidade" | "desconto" | "valorVenda" | "vendaPorSeries">): number {
  if (f.vendaPorSeries === true) return centavosDe(f.valorVenda);
  return vendaEhCalculada(f) ? Math.max(0, centavosDe(f.valorUnidade) - centavosDe(f.desconto)) : centavosDe(f.valorVenda);
}

const manual = (valor: string): Campo => ({ valor, origem: "manual" });
const manualN = (valor: number): Campo<number> => ({ valor, origem: "manual" });

/** Converte o formulário na entrada do montarDadosOS. */
export function entradaDoFormulario(
  f: FormularioOS,
  regra: Regra,
  config: Configuracoes,
  ajustes: AjusteBeneficiario[],
): EntradaOS {
  return {
    tipo: f.tipo,
    regra,
    venda: {
      canal: f.canal,
      empreendimentoChave: normalizar(f.empreendimento),
      dataVenda: f.dataVenda,
      empreendimento: manual(f.empreendimento),
      bloco: manual(f.bloco),
      unidade: manual(f.unidade),
      cliente: manual(f.cliente),
      imobiliaria: manual(f.imobiliaria),
      corretor: manual(f.corretor),
      valorUnidadeCentavos: manualN(centavosDe(f.valorUnidade) || valorVendaCentavos(f)),
      descontoCentavos: manualN(centavosDe(f.desconto)),
      valorVendaCentavos: manualN(valorVendaCentavos(f)),
      valorAtoCentavos: manualN(centavosDe(f.valorAto)),
    },
    pessoas: f.pessoas,
    valoresEditados: f.valoresEditados ?? {},
    ajustes,
    config,
    spe: { razaoSocial: manual(f.razaoSocial), cnpj: manual(f.cnpj), endereco: manual(f.endereco) },
  };
}
