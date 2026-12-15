import { describe, expect, it } from "vitest";
import { aplicarCadastro, type CadastroPessoa } from "../completar";
import { pessoaVazia } from "@/lib/comissoes/os/montar";
import type { Pessoa } from "@/lib/comissoes/os/tipos";

const cad = (o: Partial<CadastroPessoa>): CadastroPessoa => ({ tipo: "corretor", id_cv: "341", nome: "Corretor Exemplo", documento: null, banco: null, agencia: null, conta: null, titular: null, pix: "52998224725", ...o });
const pessoa = (o: Partial<Pessoa> = {}): Pessoa => ({ ...pessoaVazia(), ...o });
const campo = (valor: string, origem: "cv" | "manual" | "editado" = "cv") => ({ valor, origem });

describe("aplicarCadastro", () => {
  it("acha pelo id do CV (corretor CR) e traz o Pix", () => {
    const p = aplicarCadastro(pessoa({ nome: campo("Qualquer"), cv: { para: "CR", quem: "341" } }), [cad({})]);
    expect(p.pix).toEqual({ valor: "52998224725", origem: "config" });
  });

  it("usuário administrativo (UA) só casa com cadastro do tipo usuário", () => {
    const p = aplicarCadastro(pessoa({ cv: { para: "UA", quem: "341" } }), [cad({})]);
    expect(p.pix.valor).toBe("");
    const q = aplicarCadastro(pessoa({ cv: { para: "UA", quem: "341" } }), [cad({ tipo: "usuario" })]);
    expect(q.pix.valor).toBe("52998224725");
  });

  it("sem id do CV, acha pelo CPF ou pelo nome (se for o único)", () => {
    expect(aplicarCadastro(pessoa({ documento: campo("529.982.247-25", "manual") }), [cad({ documento: "52998224725" })]).pix.valor).toBe("52998224725");
    expect(aplicarCadastro(pessoa({ nome: campo("corretor exemplo") }), [cad({})]).pix.valor).toBe("52998224725");
    // dois com o mesmo nome e nenhum fixo: não adivinha
    expect(aplicarCadastro(pessoa({ nome: campo("Corretor Exemplo") }), [cad({}), cad({ id_cv: "9" })]).pix.valor).toBe("");
  });

  it("o fixo desempata quando o nome também existe no CV", () => {
    const p = aplicarCadastro(pessoa({ nome: campo("Carolina Salgado") }), [cad({ nome: "Carolina Salgado", tipo: "usuario", id_cv: "5", pix: null }), cad({ nome: "Carolina Salgado", tipo: "fixo", id_cv: null, pix: "carol@exemplo.com" })]);
    expect(p.pix.valor).toBe("carol@exemplo.com");
  });

  it("o Pix do cadastro vale mais que uma correção antiga, mas não que o digitado à mão na OS", () => {
    expect(aplicarCadastro(pessoa({ nome: campo("Corretor Exemplo"), pix: campo("antigo@x.com", "editado") }), [cad({})]).pix.valor).toBe("52998224725");
    expect(aplicarCadastro(pessoa({ nome: campo("Corretor Exemplo"), pix: campo("desta-os@x.com", "manual") }), [cad({})]).pix.valor).toBe("desta-os@x.com");
  });

  it("dados bancários do cadastro só entram onde está vazio e sem Pix cadastrado nada muda", () => {
    const p = aplicarCadastro(pessoa({ nome: campo("Corretor Exemplo"), banco: campo("Itaú") }), [cad({ banco: "Outro", agencia: "0001", pix: null })]);
    expect(p.banco.valor).toBe("Itaú");
    expect(p.agencia.valor).toBe("0001");
    expect(p.pix.valor).toBe("");
  });
});
