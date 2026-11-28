import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { acharEmpreendimentoPorNome, calcularSimulacaoRapida, montarDadosRapida } from '@/lib/simulacaoRapida';
import { calculateProSolutoSummary, generateIncomeBasedProSolutoFlow } from '@/lib/proSolutoCalculations';

describe('simulação rápida: dados do fluxo', () => {
  const unidade = { bloco: 'A', unit: '101', empreendimento_name: 'LIV', empreendimento_id: 'emp-1', sale_value: 300000, appraisal_value: 310000 };
  const entrada = { financiamento: 200000, subsidio: 20000, fgts: 10000, ato: 10000, comAvalista: true, comDocumentacao: true, primeiraPrestacao: 1500 };

  it('monta imóvel, carta e parâmetros com os padrões da simulação completa', () => {
    const d = montarDadosRapida(unidade, entrada);
    expect(d.property).toMatchObject({ empreendimento_id: 'emp-1', sale_value: 300000, appraisal_value: 310000 });
    expect(d.approvalLetter).toMatchObject({ financed_value: 200000, subsidy: 20000, fgts: 10000, first_installment: 1500 });
    expect(d.simulationParams).toMatchObject({ payment_day: 15, has_guarantor: true, has_documentation: true, entry_ato: 10000 });
    expect(d.simulationParams.simulation_start_date).toMatch(/^\d{4}-\d{2}-01$/);
  });

  it('o resumo do fluxo bate com o resumo do cálculo rápido (documentação sobre a avaliação)', () => {
    const d = montarDadosRapida(unidade, entrada);
    const resumo = calculateProSolutoSummary(d.property, d.approvalLetter, d.simulationParams);
    const r = calcularSimulacaoRapida({ valorImovel: 300000, valorAvaliacao: 310000, renda: 8000, ...entrada });
    expect(r.documentacao).toBe(15500);
    expect(resumo.proSolutoReal).toBe(r.proSoluto);
  });
});

describe('simulação rápida: empreendimento e taxa de obra', () => {
  const lista = [
    { id: 'a', name: 'LIV Primavera' },
    { id: 'b', name: 'Seleto Primavera' },
    { id: 'c', name: 'Prime Residencial' },
  ];

  it('acha o empreendimento ignorando acento, caixa e pontuação', () => {
    expect(acharEmpreendimentoPorNome('LIV PRIMAVERA', lista)?.id).toBe('a');
    expect(acharEmpreendimentoPorNome('  prime  residêncial ', lista)?.id).toBe('c');
  });

  it('aceita nome contido no outro só com um único candidato', () => {
    expect(acharEmpreendimentoPorNome('Prime Residencial Torre 1', lista)?.id).toBe('c');
    expect(acharEmpreendimentoPorNome('Primavera', lista)).toBeUndefined(); // LIV e Seleto: ambíguo
    expect(acharEmpreendimentoPorNome('Outro', lista)).toBeUndefined();
    expect(acharEmpreendimentoPorNome(undefined, lista)).toBeUndefined();
  });

  it('taxa de obra = primeira prestação × % de evolução do mês + 50, até a prestação do financiamento', () => {
    const empreendimento = {
      id: 'emp-1',
      name: 'LIV',
      constructionMonths: 6,
      startDate: '2026-01-01',
      // Curva cadastrada de janeiro/2026 em diante.
      monthlyEvolutionPercentages: [0, 10, 20, 30, 40, 50, 100, 100],
    };
    const d = montarDadosRapida(
      { bloco: 'A', unit: '1', empreendimento_id: 'emp-1', sale_value: 300000, appraisal_value: 300000 },
      { financiamento: 200000, subsidio: 0, fgts: 0, ato: 0, comAvalista: false, comDocumentacao: false, primeiraPrestacao: 1000 },
    );
    d.simulationParams.simulation_start_date = '2026-02-01';
    const { flow } = generateIncomeBasedProSolutoFlow(
      calculateProSolutoSummary(d.property, d.approvalLetter, d.simulationParams),
      d.simulationParams,
      8000,
      d.property,
      empreendimento,
    );
    // Mês 1 = fev/2026 (10%): taxa só começa no mês 2 (60 dias).
    expect(flow[0].constructionFee).toBe(0);
    expect(flow[1].evolutionPercentage).toBe(20);
    expect(flow[1].constructionFee).toBe(1000 * 0.2 + 50);
    expect(flow[2].constructionFee).toBe(1000 * 0.3 + 50);
  });
});

describe('simulação rápida: integração', () => {
  const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

  it('o fluxo respeita o limite e o prazo de parcelas do empreendimento e mostra a taxa de obra', () => {
    const fluxo = ler('src/components/simulacoes/FluxoRapido.tsx');
    expect(fluxo).toContain('empreendimento?.maxParcelasEntrada');
    expect(fluxo).toContain('lancamentoExcedeLimite');
    expect(fluxo).toContain('mesDentroDoPrazo');
    expect(fluxo).toContain('taxaObraDoMes');
  });

  it('a unidade vem do mapa: o modal devolve a unidade para a rápida', () => {
    expect(ler('src/components/mapa/UnidadeModal.tsx')).toContain("navigate('/dashboard/simulacao-rapida'");
    expect(ler('src/pages/SimulacaoRapida.tsx')).toContain("state: { modo: 'rapida' }");
  });
});

const base = {
  valorImovel: 300000,
  renda: 8000,
  financiamento: 200000,
  subsidio: 20000,
  fgts: 10000,
  ato: 10000,
  comAvalista: false,
  comDocumentacao: false,
};

describe('simulação rápida', () => {
  it('pró-soluto = venda − financiamento − subsídio − FGTS − ato', () => {
    const r = calcularSimulacaoRapida(base);
    expect(r.totalAPagar).toBe(70000);
    expect(r.atoEfetivo).toBe(10000);
    expect(r.proSoluto).toBe(60000);
  });

  it('teto mensal: 30% da renda, ou 35% com avalista', () => {
    expect(calcularSimulacaoRapida(base).tetoMensal).toBe(2400);
    expect(calcularSimulacaoRapida({ ...base, comAvalista: true }).tetoMensal).toBe(2800);
  });

  it('parcelas mínimas dentro do teto, arredondadas para cima', () => {
    // 60.000 / 2.400 = 25
    expect(calcularSimulacaoRapida(base).parcelasMinimas).toBe(25);
    expect(calcularSimulacaoRapida({ ...base, ato: 12000 }).parcelasMinimas).toBe(Math.ceil(58000 / 2400));
  });

  it('com documentação (5% do imóvel), o ato cobre primeiro a documentação', () => {
    const r = calcularSimulacaoRapida({ ...base, comDocumentacao: true });
    expect(r.documentacao).toBe(15000);
    expect(r.totalAPagar).toBe(85000);
    expect(r.proSoluto).toBe(75000);
  });

  it('ato maior que o total a pagar é limitado, sem pró-soluto negativo', () => {
    const r = calcularSimulacaoRapida({ ...base, ato: 999999 });
    expect(r.atoEfetivo).toBe(70000);
    expect(r.proSoluto).toBe(0);
    expect(r.parcelasMinimas).toBe(0);
  });

  it('sem renda não há teto e não dá para calcular as parcelas', () => {
    const r = calcularSimulacaoRapida({ ...base, renda: 0 });
    expect(r.tetoMensal).toBe(0);
    expect(r.parcelasMinimas).toBeNull();
  });

  it('financiamento + subsídio + FGTS acima do imóvel: nada a pagar', () => {
    const r = calcularSimulacaoRapida({ ...base, financiamento: 400000 });
    expect(r.totalAPagar).toBe(0);
    expect(r.proSoluto).toBe(0);
  });
});
