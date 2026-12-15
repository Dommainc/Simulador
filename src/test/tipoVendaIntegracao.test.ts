import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calculateProSolutoSummary, generateIncomeBasedProSolutoFlow } from '@/lib/proSolutoCalculations';
import type { ApprovalLetter, Property, SimulationParams } from '@/types/proposal';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

describe('Venda Direta: motor de cálculo', () => {
  const property: Property = { sale_value: 300000, appraisal_value: 280000 };
  const semFinanciamento: ApprovalLetter = {
    approved_value: 0, subsidy: 0, fgts: 0, entry_value: 0, financed_value: 0,
    first_installment: 0, bank: 'Caixa', amortization_system: 'SAC',
  };
  const params = {
    simulation_start_date: '2027-01-01',
    construction_months: 24,
    construction_rate: 0.009,
    entry_bands: [],
    construction_phases: [],
    apply_annual_adjustment: false,
    has_documentation: true,
    discount: 10000,
    has_guarantor: false,
    entry_ato: 120000,
    construction_start_month: 1,
    payment_day: 15,
    financing_interest_rate: 9,
    tipo_venda: 'direta',
    modalidade: 'Venda Direta',
  } as SimulationParams;

  it('o pró-soluto é venda − desconto + documentação − ato', () => {
    const resumo = calculateProSolutoSummary(property, semFinanciamento, params);
    const documentacao = 280000 * 0.05;
    expect(resumo.proSolutoReal).toBeCloseTo(300000 - 10000 + documentacao - 120000, 2);
  });

  it('sem financiamento não há taxa de obra nem prestação em nenhum mês', () => {
    const resumo = calculateProSolutoSummary(property, semFinanciamento, params);
    const { flow } = generateIncomeBasedProSolutoFlow(resumo, params, 0, property);
    expect(flow.length).toBeGreaterThan(0);
    expect(flow.every((r) => r.constructionFee === 0)).toBe(true);
    expect(flow.every((r) => (r.financingInstallment ?? 0) === 0)).toBe(true);
    expect(flow.every((r) => !r.isFinancingInstallmentMonth)).toBe(true);
  });
});

describe('Duplicar mantém o tipo de venda', () => {
  const original = {
    clients: [{ full_name: 'Ana', cpf: '111.111.111-11', monthly_income: 3000, isMainProponent: true }],
    intermediary: {},
    property: { sale_value: 300000 },
    approval_letter: { approved_value: 0, financed_value: 0, subsidy: 0, fgts: 0, first_installment: 0 },
    simulation_params: { tipo_venda: 'direta', modalidade: 'Venda Direta', entry_ato: 120000 },
  };
  const cv = {
    clientePrincipal: { full_name: 'Ana', cpf: '11111111111', monthly_income: 3500 },
    associados: [],
    financeiro: { valor_avaliacao: 280000, valor_aprovado: 190000, valor_subsidio: 12000, valor_fgts: 0, valor_prestacao: 1300 },
    intermediario: {},
  } as never;

  it('a cópia mantém o tipo e as pendências', async () => {
    const { montarCopiaSemConsulta } = await import('@/lib/duplicarSimulacao');
    const futura = { ...original, simulation_params: { tipo_venda: 'futura', pendencias_venda: ['serasa', 'bacen'] } };
    const { dados } = montarCopiaSemConsulta(futura);
    expect(dados.simulation_params).toEqual(futura.simulation_params);
  });

  it('o pré-cadastro não injeta financiamento numa Venda Direta', async () => {
    const { montarCopiaComPreCadastro } = await import('@/lib/duplicarSimulacao');
    const { dados, camposTravados } = montarCopiaComPreCadastro(original, cv, '123');
    expect(dados.approval_letter).toEqual(original.approval_letter);
    expect(camposTravados.some((c) => c.startsWith('approval.'))).toBe(false);
  });

  it('numa Venda Normal o pré-cadastro continua preenchendo a carta de aprovação', async () => {
    const { montarCopiaComPreCadastro } = await import('@/lib/duplicarSimulacao');
    const normal = { ...original, simulation_params: { entry_ato: 2000 } };
    const { dados, camposTravados } = montarCopiaComPreCadastro(normal, cv, '123');
    expect(dados.approval_letter.financed_value).toBe(190000);
    expect(camposTravados).toContain('approval.financed_value');
  });
});

describe('integração no assistente (inspeção de fonte)', () => {
  const wizard = ler('src/components/wizard/ProposalWizard.tsx');
  const simulacao = ler('src/components/wizard/steps/SimulationStep.tsx');
  const contexto = ler('src/contexts/ProposalContext.tsx');
  const novaSimulacao = ler('src/pages/NovaSimulacao.tsx');

  it('o assistente abre o diálogo de tipo numa simulação nova, nos dois caminhos', () => {
    expect(wizard).toContain('EscolhaTipoVendaDialog');
    // Nova simulação (sem nada carregado) e Mapa (unidade pré-selecionada).
    expect(wizard).toMatch(/!loadSimulation \|\| loadSimulation\._fromMapa === true/);
  });

  it('o diálogo espera a decisão do rascunho e não aparece em simulação salva', () => {
    expect(wizard).toContain('adiarEscolhaTipo');
    expect(novaSimulacao).toMatch(/adiarEscolhaTipo=\{!!draft && !draftDismissed\}/);
    expect(wizard).toMatch(/!simulationId/);
  });

  it('a Venda Direta grava a modalidade fixa "Venda Direta"', () => {
    expect(wizard).toMatch(/tipo === 'direta' \? \{ modalidade: 'Venda Direta' as const \}/);
  });

  it('a validação do ato usa o mínimo de 40% na Venda Direta', () => {
    expect(wizard).toContain('validarAtoDireta');
    expect(wizard).toMatch(/!ehDireta && !simulation_params\.modalidade/);
  });

  it('a lista de modalidades não oferece mais "Venda Direta" (só mantém o valor de simulações antigas)', () => {
    expect(simulacao).toMatch(/<SelectItem value="MCMV">/);
    expect(simulacao).toMatch(/<SelectItem value="SBPE">/);
    expect(simulacao).toMatch(/simulation_params\.modalidade === 'Venda Direta' && \(/);
  });

  it('as etapas seguintes dependem do tipo: a Direta pula a Carta de Aprovação', () => {
    expect(contexto).toContain('etapasDoTipo(tipoDaSimulacao(state.proposal.simulation_params), stepOrder)');
  });

  it('o ato mínimo também é conferido ao sair de Cálculos', () => {
    expect(wizard).toMatch(/currentStep === 'calculations' && tipoDaSimulacao\(simulation_params\) === 'direta'/);
  });

  it('o ato vem do CV na Venda Direta e a carta de aprovação não é preenchida', () => {
    const clientes = ler('src/components/wizard/steps/ClientsStep.tsx');
    const hook = ler('src/hooks/useCVCRMLookup.ts');
    const funcao = ler('supabase/functions/cv-crm-lookup/index.ts');
    expect(funcao).toMatch(/valor_ato:\s+pre\.valor_ato/);
    expect(hook).toMatch(/valor_ato:\s+pv\(data\.financeiro\?\.valor_ato\)/);
    expect(clientes).toMatch(/entry_ato: atoDoCv/);
    expect(clientes).toMatch(/if \(!ehDireta\) \{\s+dispatch\(\{\s+type: 'UPDATE_APPROVAL_LETTER'/);
    // O ato do CV não pode ser sobrescrito pelo outro dispatch de parâmetros (que usa o mesmo estado).
    expect(clientes).toContain('...paramsBase,');
  });

  it('o resumo da Venda Direta não exige a observação da Carta de Aprovação', () => {
    const resumo = ler('src/components/wizard/steps/SummaryStep.tsx');
    expect(resumo).toMatch(/!ehDireta && !approval_letter\.approval_observation/);
  });
});

describe('PDF por tipo de venda (inspeção de fonte)', () => {
  const pdf = ler('src/lib/pdfGenerator.ts');

  it('a Venda Futura ganha a página do termo; a Normal não', () => {
    expect(pdf).toMatch(/if \(tipo === 'futura'\) renderTermoVendaFutura\(doc, data, assets\)/);
    expect(pdf).toContain('montarTermoVendaFutura');
  });

  it('a Venda Direta troca o resumo financeiro, sem banco, financiamento, subsídio, FGTS nem comprometimento', () => {
    const inicio = pdf.indexOf('const rows: [string, string, number][] = direta');
    const fim = pdf.indexOf(': [', inicio + 40);
    // Só o código do ramo: os comentários podem citar o que ficou de fora.
    const ramoDireta = pdf
      .slice(inicio, fim)
      .split('\n')
      .filter((linha) => !linha.trim().startsWith('//'))
      .join('\n');
    expect(ramoDireta).toContain('Ato mínimo de 40%');
    for (const proibido of ['Banco', 'Financiamento', 'Subsídio', 'FGTS', 'Amortização', 'Comprometimento']) {
      expect(ramoDireta).not.toContain(proibido);
    }
    expect(pdf).toContain('SALDO PARCELADO COM A CONSTRUTORA');
  });

  it('o cartão de limites de comprometimento só existe fora da Venda Direta', () => {
    expect(pdf).toMatch(/if \(!direta\) \{\s+card\('Limites de Comprometimento'/);
  });

  it('a tabela da Venda Direta não tem Taxa de Obra nem Comprometimento', () => {
    expect(pdf).toContain("HEAD_DIRETA = ['Mês', 'Data', 'Parcela', 'Total', 'Obs.']");
  });

  it('a prévia de Aprovações (dados crus) acha o tipo em simulation_params', () => {
    expect(pdf).toMatch(/data\.tipoVenda \?\? tipoDaSimulacao\(params\)/);
  });

  it('todos os pontos que montam o PDF passam o tipo de venda', () => {
    for (const arquivo of [
      'src/components/wizard/steps/SummaryStep.tsx',
      'src/components/wizard/steps/CalculationsStep.tsx',
      'src/pages/MeusRegistros.tsx',
      'src/pages/GerenteMeuTime.tsx',
      'src/pages/admin/AdminSimulacoes.tsx',
    ]) {
      expect(ler(arquivo), arquivo).toMatch(/tipoVenda:/);
    }
  });
});
