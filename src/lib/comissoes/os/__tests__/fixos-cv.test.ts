import { describe, expect, it } from "vitest";
import { pessoaFixa, pessoaGerenteTreinamento } from "@/lib/comissoes/os/fixos";
import { pessoaVazia } from "@/lib/comissoes/os/montar";
import type { Pessoa } from "@/lib/comissoes/os/tipos";
import type { PessoaCV } from "@/lib/comissoes/cv/pessoas";

// Conversor de teste: só copia o nome e o código do CV.
const converter = (p: PessoaCV): Pessoa => ({ ...pessoaVazia(), nome: { valor: p.nome, origem: "cv" } }) as Pessoa;
const pessoaNoCV = (nome: string) => ({ nome }) as unknown as PessoaCV;

describe("beneficiários fixos com código no CV", () => {
  it("Carolina (diretor House) sai com o código de usuário 137 mesmo fora da lista da reserva", () => {
    const p = pessoaFixa("diretor", [], converter)!;
    expect(p.nome.valor).toBe("Carolina Salgado");
    expect(p.cv).toEqual({ para: "UA", quem: "137" });
  });

  it("Yuri (diretor de vendas) sai com o código 44 mesmo fora da lista da reserva", () => {
    const p = pessoaFixa("diretorVendas", undefined, converter)!;
    expect(p.nome.valor).toBe("Yuri Ricardo Salvador");
    expect(p.cv).toEqual({ para: "UA", quem: "44" });
  });

  it("o código fixo vale mesmo quando a pessoa aparece na lista da reserva com outro nome", () => {
    // "Yuri Salvador" não casa pelo nome exato, mas o código 44 continua valendo.
    const p = pessoaFixa("diretorVendas", [pessoaNoCV("Yuri Salvador")], converter)!;
    expect(p.cv).toEqual({ para: "UA", quem: "44" });
  });

  it("quando a pessoa aparece na lista pelo nome exato, o código fixo prevalece", () => {
    const p = pessoaFixa("diretor", [pessoaNoCV("Carolina Salgado")], converter)!;
    expect(p.cv).toEqual({ para: "UA", quem: "137" });
  });

  it("usa os códigos configurados (Configurações) em vez dos padrões do código", () => {
    const p = pessoaFixa("diretor", [], converter, { diretor: { para: "UI", quem: "999" } })!;
    expect(p.cv).toEqual({ para: "UI", quem: "999" });
    // papel sem código configurado: sai só com o nome, como pessoa informada à mão
    expect(pessoaFixa("diretorVendas", [], converter, {})!.cv).toBeUndefined();
  });

  it("o valor fixo do gerente de treinamento vem do parâmetro, com o padrão de R$ 300 se não vier", () => {
    expect(pessoaGerenteTreinamento([], converter, 35000).valorFixoCentavos).toBe(35000);
    expect(pessoaGerenteTreinamento([], converter).valorFixoCentavos).toBe(30000);
  });

  it("papel que não é fixo continua sem pessoa fixa", () => {
    expect(pessoaFixa("gerente", [], converter)).toBeNull();
    expect(pessoaFixa("corretor", [], converter)).toBeNull();
  });
});
