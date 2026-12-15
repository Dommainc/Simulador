// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { OSDocumento } from "../OSDocumento";
import { entradaExemplo, pessoaExemplo, REGRA_EXEMPLO } from "@/lib/comissoes/os/exemplo";
import { montarDadosOS } from "@/lib/comissoes/os/montar";

function contarPaginas(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

/** Cenário do mockup "Liberação de Comissão": só o corretor recebe (sem gerente, coordenador nem diretor). */
function entradaDoMockup() {
  const e = entradaExemplo();
  const regra = { ...REGRA_EXEMPLO, id: "so-corretor", dommaMinimoCentavos: null, papeis: [{ papel: "corretor", base: "venda" as const, percentual: 2.5, pctAntecipacao: 0, ordemAntecipacao: 0 }] };
  return { ...e, regra, pessoas: { corretor: [pessoaExemplo("Corretor Teste", "")] } };
}

describe("OSDocumento (layout Liberação de Comissão)", () => {
  it("o cenário do mockup, com um só beneficiário, cabe em uma página", async () => {
    const pdf = await renderToBuffer(<OSDocumento dados={montarDadosOS(entradaDoMockup())} numero="OS-2026-00001" />);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(contarPaginas(pdf)).toBe(1);
  });

  it("uma OS com vários recebedores também cabe em uma página", async () => {
    const pdf = await renderToBuffer(<OSDocumento dados={montarDadosOS(entradaExemplo())} numero="OS-2026-00001" />);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(contarPaginas(pdf)).toBe(1);
  });

  it("mesmo com muitos beneficiários, tudo fica em uma página", async () => {
    const e = entradaExemplo();
    e.pessoas.coordenador = Array.from({ length: 10 }, (_, i) =>
      pessoaExemplo(`Coordenador ${i + 1}`, `${String(i).padStart(3, "0")}.000.000-00`, { pix: `chave${i}` }),
    );
    const pdf = await renderToBuffer(<OSDocumento dados={montarDadosOS(e)} />);
    expect(contarPaginas(pdf)).toBe(1);
  });

  it("gera a OS de prêmio", async () => {
    const e = entradaDoMockup();
    e.tipo = "premio";
    const pdf = await renderToBuffer(<OSDocumento dados={montarDadosOS(e)} />);
    expect(contarPaginas(pdf)).toBe(1);
  });

  it("não quebra com texto de aviso vazio, valores editados à mão e dados da SPE em branco", async () => {
    const e = entradaDoMockup();
    e.config = { ...e.config, aviso: "" };
    e.valoresEditados = { "corretor:0": 123456 };
    e.spe = { razaoSocial: { valor: "", origem: "manual" }, cnpj: { valor: "", origem: "manual" }, endereco: { valor: "", origem: "manual" } };
    const pdf = await renderToBuffer(<OSDocumento dados={montarDadosOS(e)} />);
    expect(contarPaginas(pdf)).toBe(1);
  });
});
