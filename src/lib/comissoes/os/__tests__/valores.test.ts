import { describe, expect, it } from "vitest";
import { entradaExemplo } from "../exemplo";
import { montarDadosOS } from "../montar";
import { comValor, reindexarAoRemover, semValoresDoPapel } from "../valores";

describe("valores de comissão editados à mão", () => {
  it("o valor editado vale mais que o da regra, e o total da OS acompanha", () => {
    const e = entradaExemplo();
    const base = montarDadosOS(e);
    const gerente = base.beneficiarios.find((b) => b.papel === "gerenciaDomma")!;
    const os = montarDadosOS({ ...e, valoresEditados: { "gerenciaDomma:0": 300000 } });
    const g = os.beneficiarios.find((b) => b.papel === "gerenciaDomma")!;
    expect(g).toMatchObject({ valorCentavos: 300000, valorRegraCentavos: gerente.valorRegraCentavos, editado: true });
    expect(os.totalCentavos).toBe(base.totalCentavos - gerente.valorCentavos + 300000);
    // quem não foi editado fica como está e não leva a marca
    expect(os.beneficiarios.find((b) => b.papel === "viabilizador")!.editado).toBeUndefined();
  });

  it("dá para editar o destinatário principal (posição 0 do papel principal)", () => {
    const e = entradaExemplo();
    const os = montarDadosOS({ ...e, valoresEditados: { "imobiliaria:0": 1000000 } });
    expect(os.principal).toMatchObject({ valorCentavos: 1000000, editado: true });
    expect(os.principal.valorRegraCentavos).toBe(montarDadosOS(e).principal.valorRegraCentavos);
  });

  it("com dois coordenadores, cada um tem o seu valor", () => {
    const e = entradaExemplo();
    const os = montarDadosOS({ ...e, valoresEditados: { "coordenador:1": 50000 } });
    const coords = os.beneficiarios.filter((b) => b.papel === "coordenador");
    expect(coords.map((c) => c.editado)).toEqual([undefined, true]);
    expect(coords[1].valorCentavos).toBe(50000);
    expect(coords[0].valorCentavos).toBe(coords[0].valorRegraCentavos);
  });

  it("o valor editado vale também quando a OS usa os valores do CV", () => {
    const e = entradaExemplo();
    const pessoas = { ...e.pessoas, gerenciaDomma: [{ ...e.pessoas.gerenciaDomma[0], valorCvCentavos: 111100 }] };
    const semEdicao = montarDadosOS({ ...e, pessoas, valoresDoCV: true });
    expect(semEdicao.beneficiarios.find((b) => b.papel === "gerenciaDomma")!.valorCentavos).toBe(111100);
    const comEdicao = montarDadosOS({ ...e, pessoas, valoresDoCV: true, valoresEditados: { "gerenciaDomma:0": 222200 } });
    expect(comEdicao.beneficiarios.find((b) => b.papel === "gerenciaDomma")!.valorCentavos).toBe(222200);
  });
});

describe("chaves dos valores editados", () => {
  it("tirar um papel apaga só os valores dele", () => {
    expect(semValoresDoPapel({ "coordenador:0": 1, "coordenador:1": 2, "diretor:0": 3 }, "coordenador")).toEqual({ "diretor:0": 3 });
  });

  it("remover uma pessoa apaga o valor dela e sobe as seguintes, sem mexer nos outros papéis", () => {
    expect(reindexarAoRemover({ "coordenador:0": 10, "coordenador:1": 20, "coordenador:2": 30, "diretor:1": 99 }, "coordenador", 1)).toEqual({
      "coordenador:0": 10,
      "coordenador:1": 30,
      "diretor:1": 99,
    });
  });

  it("comValor guarda, troca e (com null) tira; nunca negativo", () => {
    let v = comValor({}, "diretor", 0, 12345);
    expect(v).toEqual({ "diretor:0": 12345 });
    v = comValor(v, "diretor", 0, 500);
    expect(v).toEqual({ "diretor:0": 500 });
    expect(comValor(v, "diretor", 0, null)).toEqual({});
    expect(comValor({}, "diretor", 0, -5)).toEqual({ "diretor:0": 0 });
  });
});
