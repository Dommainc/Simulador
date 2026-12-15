import { describe, it, expect } from 'vitest';
import { estadoBotaoConferencia, idPreCadastro } from '../lib/conferenciaDocumentos';

describe('idPreCadastro', () => {
  it('lê o pré-cadastro guardado na simulação (texto ou número)', () => {
    expect(idPreCadastro({ dados_completos: { precadastro_id: '2942' } })).toBe(2942);
    expect(idPreCadastro({ dados_completos: { precadastro_id: 2942 } })).toBe(2942);
    expect(idPreCadastro({ dados_completos: { precadastro_id: ' 2942 ' } })).toBe(2942);
  });

  it('devolve null sem pré-cadastro ou com valor que não é um número positivo', () => {
    expect(idPreCadastro({ dados_completos: null })).toBeNull();
    expect(idPreCadastro({ dados_completos: {} })).toBeNull();
    for (const ruim of ['', 'abc', '0', '-3', '12a', '1.5', null, undefined]) {
      expect(idPreCadastro({ dados_completos: { precadastro_id: ruim } }), String(ruim)).toBeNull();
    }
  });
});

describe('estadoBotaoConferencia', () => {
  const base = { podeExecutar: true, precadastroId: 2942, pedidoAtivo: null, agenteAtivo: true as boolean | null };

  it('some para quem não tem a permissão de executar', () => {
    expect(estadoBotaoConferencia({ ...base, podeExecutar: false })).toEqual({ visivel: false, habilitado: false, motivo: null });
  });

  it('fica desativado, com o motivo, quando a simulação não tem pré-cadastro', () => {
    const e = estadoBotaoConferencia({ ...base, precadastroId: null });
    expect(e.visivel).toBe(true);
    expect(e.habilitado).toBe(false);
    expect(e.motivo).toMatch(/pré-cadastro vinculado/);
  });

  it('fica desativado quando o administrador desligou a conferência', () => {
    const e = estadoBotaoConferencia({ ...base, agenteAtivo: false });
    expect(e.habilitado).toBe(false);
    expect(e.motivo).toMatch(/desligada pelo administrador/);
  });

  it('sem saber se está ligada (sem configuração), fica desativado: falha para o lado seguro', () => {
    const e = estadoBotaoConferencia({ ...base, agenteAtivo: null });
    expect(e.habilitado).toBe(false);
    expect(e.motivo).toMatch(/ligada/);
  });

  it('fica desativado enquanto há uma conferência pendente ou em execução', () => {
    expect(estadoBotaoConferencia({ ...base, pedidoAtivo: 'pendente' })).toMatchObject({ habilitado: false, motivo: expect.stringMatching(/pendente/) });
    expect(estadoBotaoConferencia({ ...base, pedidoAtivo: 'executando' })).toMatchObject({ habilitado: false, motivo: expect.stringMatching(/em execução/) });
  });

  it('habilitado quando tudo está em ordem', () => {
    expect(estadoBotaoConferencia(base)).toEqual({ visivel: true, habilitado: true, motivo: null });
  });

  it('a falta de pré-cadastro vem antes dos demais motivos', () => {
    expect(estadoBotaoConferencia({ ...base, precadastroId: null, agenteAtivo: false, pedidoAtivo: 'pendente' }).motivo).toMatch(/pré-cadastro vinculado/);
  });
});
