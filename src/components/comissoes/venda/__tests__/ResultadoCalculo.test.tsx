import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { entradaExemplo, REGRA_EXEMPLO } from "@/lib/comissoes/os/exemplo";
import { montarDadosOS } from "@/lib/comissoes/os/montar";
import { ResultadoCalculo } from "../ResultadoCalculo";

afterEach(cleanup);

const CONTRATO = 35200000;
const ATO = 200000;
// formatarBRL usa espaço não separável; o Testing Library normaliza o texto da tela para espaço comum.
const brl = (centavos: number) => formatarBRL(centavos).replace(/\s/g, " ");

describe("ResultadoCalculo", () => {
  it("mostra o total e a divisão do ato a partir do cálculo da OS", () => {
    const dados = montarDadosOS(entradaExemplo());
    render(<ResultadoCalculo dados={dados} regra={REGRA_EXEMPLO} contratoCentavos={CONTRATO} atoCentavos={ATO} />);

    expect(screen.getAllByText(brl(dados.calculo.totalComissoesCentavos)).length).toBeGreaterThan(0);
    expect(screen.getByText("Fica com a Domma")).toBeTruthy();
    expect(screen.getByText("Antecipado no ato")).toBeTruthy();
    expect(screen.getByText("Como o ato é distribuído")).toBeTruthy();
    // uma linha por papel da regra
    for (const p of dados.calculo.porPapel) expect(screen.getAllByText(brl(p.comissaoCentavos)).length).toBeGreaterThan(0);
  });

  it("sem parte Domma na regra (prêmio) não mostra ato nem antecipação", () => {
    const regra = { ...REGRA_EXEMPLO, dommaMinimoCentavos: null };
    const dados = montarDadosOS({ ...entradaExemplo(), regra });
    render(<ResultadoCalculo dados={dados} regra={regra} contratoCentavos={CONTRATO} atoCentavos={ATO} />);

    expect(screen.queryByText("Antecipado no ato")).toBeNull();
    expect(screen.queryByText("Como o ato é distribuído")).toBeNull();
    expect(screen.getByText("Pagamentos por participante")).toBeTruthy();
  });

  it("a memória de cálculo liga e desliga", () => {
    const dados = montarDadosOS(entradaExemplo());
    render(<ResultadoCalculo dados={dados} regra={REGRA_EXEMPLO} contratoCentavos={CONTRATO} atoCentavos={ATO} />);

    const chave = screen.getByRole("switch", { name: /memória de cálculo/i });
    expect(chave.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryAllByText(/ × R\$/).length).toBe(0);
    fireEvent.click(chave);
    expect(chave.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryAllByText(/ × R\$/).length).toBeGreaterThan(0);
  });
});
