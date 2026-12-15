import { REGRAS_SEED } from "@/lib/comissoes/motor/seed";
import type { Regra } from "@/lib/comissoes/motor/tipos";
import { pessoaVazia, type EntradaOS } from "./montar";
import type { Campo, CampoPessoa, Pessoa } from "./tipos";

/**
 * Cenário do modelo de OS Liv 98 (Liv Primavera, Bl 01, Un 305) com pessoas fictícias.
 * Usado nos testes e na página de prévia do PDF em desenvolvimento.
 */

export const cv = <T>(valor: T): Campo<T> => ({ valor, origem: "cv" });

export function pessoaExemplo(nome: string, documento: string, extra: Partial<Record<CampoPessoa, string>> = {}): Pessoa {
  const p = pessoaVazia();
  p.nome = cv(nome);
  p.documento = cv(documento);
  p.titular = cv(nome);
  for (const [k, v] of Object.entries(extra)) p[k as CampoPessoa] = cv(v);
  return p;
}

export const REGRA_EXEMPLO: Regra = {
  ...REGRAS_SEED.imob_ate_5,
  id: "regra-liv",
  papeis: [
    ...REGRAS_SEED.imob_ate_5.papeis,
    { papel: "gerenciaDomma", base: "venda", percentual: 0.6, pctAntecipacao: 0, ordemAntecipacao: 0 },
    { papel: "coordenador", base: "venda", percentual: 0.075, pctAntecipacao: 0, ordemAntecipacao: 0 },
    { papel: "diretor", base: "fixo", percentual: 0, valorFixoCentavos: 120600, pctAntecipacao: 0, ordemAntecipacao: 0 },
  ],
};

export function entradaExemplo(): EntradaOS {
  return {
    tipo: "comissao",
    regra: REGRA_EXEMPLO,
    venda: {
      canal: "imob",
      empreendimentoChave: "liv-primavera",
      dataVenda: "2026-10-01",
      empreendimento: cv("Liv Primavera"),
      bloco: cv("Bloco 01"),
      unidade: cv("305"),
      cliente: cv("Cliente Exemplo"),
      imobiliaria: cv("Imobiliária Exemplo"),
      corretor: cv("Corretor Exemplo"),
      valorUnidadeCentavos: cv(36400000),
      descontoCentavos: cv(1200000),
      valorVendaCentavos: cv(35200000),
      valorAtoCentavos: cv(200000),
    },
    pessoas: {
      viabilizador: [pessoaExemplo("Viabilizador Exemplo", "111.111.111-11", { pix: "viab@exemplo.com" })],
      gerenciaDomma: [pessoaExemplo("Gerente Exemplo", "222.222.222-22", { banco: "Banco A", agencia: "0001", conta: "123-4" })],
      coordenador: [
        pessoaExemplo("Coordenadora Um", "333.333.333-33", { pix: "21999990000" }),
        pessoaExemplo("Coordenador Dois", "444.444.444-44", { banco: "Banco B", agencia: "1284", conta: "26049-5" }),
      ],
      diretor: [pessoaExemplo("Diretor Exemplo", "555.555.555-55")],
    },
    ajustes: [],
    config: {
      diretor_vendas: "Dir Vendas",
      diretor_financeiro: "Dir Financeiro",
      aviso: "Aviso padrão",
    },
    spe: { razaoSocial: cv("SPE Exemplo Ltda"), cnpj: cv("48.519.392/0001-26"), endereco: cv("Estrada Exemplo, s/n") },
  };
}
