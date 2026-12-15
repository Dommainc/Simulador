import { describe, expect, it } from 'vitest';
import { mensagemDoErroDeEnvio, motivoQueImpedeEnvio, type DadosDoEnvio } from '@/lib/envioAprovacao';

/** Simulação completa de Venda Financiada, com pré-cadastro. */
function completa(sobrescrever: Partial<DadosDoEnvio> = {}): DadosDoEnvio {
  return {
    clients: [{
      full_name: 'Ana Souza', cpf: '111', rg: '222', birth_date: '1990-01-01', estado_civil: 'solteiro',
      cep: '25000-000', phone: '21999', email: 'ana@teste.com', address: 'Rua A', bairro: 'Centro',
      monthly_income: 6000, isMainProponent: true,
    }],
    property: { empreendimento_id: 'emp-1', block: 'A', unit: '101', sale_value: 300000, appraisal_value: 300000 },
    intermediary: { imobiliaria_name: 'Imob', corretor_name: 'Corretor', manager_name: 'Gerente', cca_company_name: 'CCA' },
    approval_letter: { financed_value: 200000, first_installment: 2000, approval_observation: 'Aprovado' },
    simulation_params: { tipo_venda: 'normal', entry_ato: 50000, payment_day: 10, modalidade: 'SAC' },
    precadastro_id: '2942',
    ...sobrescrever,
  };
}

describe('motivo que impede o envio para aprovação', () => {
  it('deixa enviar uma simulação completa, com pré-cadastro', () => {
    expect(motivoQueImpedeEnvio(completa())).toBeNull();
  });

  it('Venda Financiada sem pré-cadastro não envia, com a mensagem clara', () => {
    expect(motivoQueImpedeEnvio(completa({ precadastro_id: null }))).toBe('Vincule um pré-cadastro para continuar.');
    expect(motivoQueImpedeEnvio(completa({ precadastro_id: '  ' }))).toBe('Vincule um pré-cadastro para continuar.');
  });

  it('Venda Futura envia sem pré-cadastro, desde que tenha pendências', () => {
    const futura = (pendencias: string[]) => completa({
      precadastro_id: null,
      simulation_params: { tipo_venda: 'futura', pendencias_venda: pendencias, entry_ato: 50000, payment_day: 10, modalidade: 'SAC' },
      approval_letter: { financed_value: 200000, first_installment: 2000, approval_observation: 'Ok' },
    });
    expect(motivoQueImpedeEnvio(futura(['serasa']))).toBeNull();
    expect(motivoQueImpedeEnvio(futura([]))).toBe('Marque ao menos uma pendência do cliente.');
  });

  it('avisa o que falta quando a simulação está incompleta', () => {
    const motivo = motivoQueImpedeEnvio(completa({ clients: [{ full_name: 'Ana', isMainProponent: true }] }));
    expect(motivo).toMatch(/^Preencha todos os campos da simulação: /);
    expect(motivo).toMatch(/CPF/);
    expect(motivo).toMatch(/Renda/);
  });

  it('o ato mínimo da Venda Financiada é R$ 1.000', () => {
    const motivo = motivoQueImpedeEnvio(completa({ simulation_params: { tipo_venda: 'normal', entry_ato: 500, payment_day: 10, modalidade: 'SAC' } }));
    expect(motivo).toMatch(/R\$ 1\.000,00/);
  });

  it('Venda Direta não pede Carta de Aprovação e exige 40% de ato', () => {
    const direta = (ato: number) => completa({
      approval_letter: {},
      simulation_params: { tipo_venda: 'direta', entry_ato: ato, payment_day: 10 },
    });
    expect(motivoQueImpedeEnvio(direta(120000))).toBeNull();
    expect(motivoQueImpedeEnvio(direta(100000))).toMatch(/40%/);
  });

  it('sem dados completos, pede para salvar antes', () => {
    expect(motivoQueImpedeEnvio(null)).toMatch(/Salve a simulação/);
  });
});

describe('mensagem do erro ao enviar', () => {
  it('traduz a trava do banco para a mensagem de pré-cadastro', () => {
    const erro = { message: 'Informe o ID do pré-cadastro (CV CRM) antes de enviar a simulação para aprovação.' };
    expect(mensagemDoErroDeEnvio(erro)).toBe('Vincule um pré-cadastro para continuar.');
  });

  it('usa uma mensagem genérica para os outros erros', () => {
    expect(mensagemDoErroDeEnvio(new Error('timeout'))).toMatch(/Não foi possível enviar/);
    expect(mensagemDoErroDeEnvio(undefined)).toMatch(/Não foi possível enviar/);
  });
});
