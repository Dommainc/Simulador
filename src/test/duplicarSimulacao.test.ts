import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CVCRMResult } from '@/hooks/useCVCRMLookup';
import { montarCopiaComPreCadastro, montarCopiaSemConsulta } from '@/lib/duplicarSimulacao';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

const original = {
  clients: [
    {
      full_name: 'Ana Souza', cpf: '111.111.111-11', rg: 'RG-ANA', address: 'Rua A, 10', bairro: 'Centro', cep: '25000-000',
      profissao: 'Professora', monthly_income: 3000, estado_civil: 'Casado', phone: '21 9999-0000', isMainProponent: true,
    },
    {
      full_name: 'Bruno Souza', cpf: '222.222.222-22', rg: 'RG-BRUNO', address: 'Rua A, 10', bairro: 'Centro', cep: '25000-000',
      profissao: 'Motorista', monthly_income: 2000, estado_civil: 'Casado', vinculo: 'Cônjuge', isMainProponent: false,
    },
  ],
  intermediary: { imobiliaria_name: 'Imob Antiga', corretor_name: 'Carlos', manager_name: 'Gerente X', cca_company_name: 'CCA Velha', cca_company_id: 'cca-velha' },
  property: { empreendimento_id: 'emp-1', empreendimento_name: 'Prime Caxias', block: 'BL 01', unit: '708', sale_value: 257000, appraisal_value: 270000 },
  approval_letter: { approved_value: 180000, financed_value: 180000, subsidy: 10000, fgts: 5000, first_installment: 1200, bank: 'Caixa', amortization_system: 'SAC', entry_value: 0 },
  simulation_params: { discount: 1000, entry_ato: 2000 },
  flow: [{ month: 1, proSolutoPayment: 500 }],
  isManualMode: true,
};

const cv = (extra: Partial<CVCRMResult> = {}): CVCRMResult => ({
  clientePrincipal: { full_name: 'Ana Souza', cpf: '11111111111', phone: '21 98888-7777', email: 'ana@x.com', birth_date: '1990-01-01', estado_civil: 'Casado', monthly_income: 3500, rg: '', address: '' },
  associados: [{ full_name: 'Bruno Souza', cpf: '22222222222', phone: '', email: '', birth_date: '', estado_civil: '', monthly_income: 2500, vinculo: 'Cônjuge' }],
  financeiro: { valor_avaliacao: 280000, valor_aprovado: 190000, valor_subsidio: 12000, valor_fgts: 0, valor_prestacao: 1300, prazo_financiamento: 420, renda_total: 6000 },
  intermediario: { imobiliaria_name: 'Imob Nova', corretor_name: 'Carlos Silva', corretor_email: 'c@x.com', cca_company_name: 'CCA Nova' },
  empreendimento_nome: 'Prime Caxias',
  ...extra,
});

describe('montarCopiaComPreCadastro', () => {
  it('atualiza o que o pré-cadastro traz e mantém RG, endereço e profissão de quem tem o mesmo CPF', () => {
    const { dados } = montarCopiaComPreCadastro(original, cv(), '12345', 'cca-nova');
    const [ana, bruno] = dados.clients;
    expect(ana).toMatchObject({
      full_name: 'Ana Souza', phone: '21 98888-7777', email: 'ana@x.com', monthly_income: 3500,
      rg: 'RG-ANA', address: 'Rua A, 10', cep: '25000-000', profissao: 'Professora', isMainProponent: true,
    });
    expect(bruno).toMatchObject({ monthly_income: 2500, rg: 'RG-BRUNO', profissao: 'Motorista', vinculo: 'Cônjuge', isMainProponent: false });
    // Campo vazio no CV não apaga o que havia.
    expect(bruno.estado_civil).toBe('Casado');
  });

  it('pessoa nova (CPF diferente) não herda dados de ninguém', () => {
    const outro = cv({ associados: [{ full_name: 'Carla', cpf: '33333333333', monthly_income: 1500, estado_civil: 'Solteiro' }] });
    const { dados } = montarCopiaComPreCadastro(original, outro, '12345');
    expect(dados.clients).toHaveLength(2);
    expect(dados.clients[1]).toMatchObject({ full_name: 'Carla', rg: '', address: '', vinculo: 'Segundo Proponente' });
  });

  it('atualiza intermediário, carta de aprovação e avaliação; imóvel, condições e fluxo ficam', () => {
    const { dados } = montarCopiaComPreCadastro(original, cv(), '12345', 'cca-nova');
    expect(dados.intermediary).toMatchObject({ imobiliaria_name: 'Imob Nova', corretor_name: 'Carlos Silva', cca_company_name: 'CCA Nova', cca_company_id: 'cca-nova', manager_name: 'Gerente X' });
    expect(dados.approval_letter).toMatchObject({ approved_value: 190000, financed_value: 190000, subsidy: 12000, fgts: 0, first_installment: 1300, bank: 'Caixa' });
    expect(dados.property).toMatchObject({ appraisal_value: 280000, block: 'BL 01', unit: '708', sale_value: 257000 });
    expect(dados.simulation_params).toEqual(original.simulation_params);
    expect(dados.flow).toEqual(original.flow);
    expect(dados.isManualMode).toBe(true);
  });

  it('guarda o número, marca como cópia e não altera a original', () => {
    const antes = JSON.stringify(original);
    const { dados, camposTravados } = montarCopiaComPreCadastro(original, cv(), ' 12345 '.trim());
    expect(dados.precadastro_id).toBe('12345');
    expect(dados._duplicada).toBe(true);
    expect(camposTravados).toContain('clients.1.monthly_income');
    expect(camposTravados).toContain('approval.subsidy');
    expect(JSON.stringify(original)).toBe(antes);
  });
});

describe('montarCopiaSemConsulta', () => {
  it('copia como está e guarda o número só se informado', () => {
    expect(montarCopiaSemConsulta(original).dados.precadastro_id).toBeUndefined();
    expect(montarCopiaSemConsulta(original, ' 987 ').dados).toMatchObject({ precadastro_id: '987', _duplicada: true });
    expect(montarCopiaSemConsulta(original).camposTravados).toEqual([]);
  });
});

describe('número do pré-cadastro é guardado com a simulação', () => {
  it('a busca da etapa Clientes guarda o número e o salvamento grava', () => {
    expect(ler('src/components/wizard/steps/ClientsStep.tsx')).toContain("dispatch({ type: 'SET_PRECADASTRO', payload: cvCrmId.trim() });");
    expect(ler('src/components/wizard/steps/SummaryStep.tsx')).toContain('precadastro_id: state.proposal.precadastro_id ?? null,');
  });

  it('reabrir a simulação recupera o número', () => {
    expect(ler('src/components/wizard/ProposalWizard.tsx')).toContain("dispatch({ type: 'SET_PRECADASTRO', payload: String(data.precadastro_id) })");
  });

  it('a cópia abre como simulação nova e passa pelo guarda de acesso', () => {
    const dialog = ler('src/components/simulacoes/DuplicarSimulacaoDialog.tsx');
    expect(dialog).toContain("navigate('/dashboard/nova-simulacao', {");
    expect(dialog).not.toContain('simulationId');
    expect(ler('src/components/guards/NovaSimulacaoGuard.tsx')).toContain('state?.loadSimulation?._duplicada === true');
    expect(ler('src/pages/MeusRegistros.tsx')).not.toContain("cliente_nome: simulacao.cliente_nome + ' (cópia)'");
  });
});
