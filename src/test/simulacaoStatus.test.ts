import { describe, it, expect } from 'vitest';
import {
  patchAprovar,
  patchRejeitar,
  patchEnviarParaAprovacao,
} from '@/lib/simulacaoStatus';

/**
 * O que estes testes protegem: antes da centralização, cada tela escrevia um
 * subconjunto diferente dos campos. O painel admin aprovava sem gravar
 * `aprovado_por`, e nenhuma das telas limpava a transição anterior — uma simulação
 * rejeitada continuava carregando o `aprovado_por` de uma aprovação passada.
 *
 * A regra que vale para as três: cada transição grava o estado completo.
 */

const CAMPOS = ['status', 'aprovado_por', 'aprovado_em', 'motivo_rejeicao'] as const;

describe('transições de status da simulação', () => {
  it('toda transição escreve os quatro campos, sem deixar nenhum de fora', () => {
    for (const patch of [
      patchEnviarParaAprovacao(),
      patchAprovar('user-1'),
      patchRejeitar('renda insuficiente'),
    ]) {
      expect(Object.keys(patch).sort()).toEqual([...CAMPOS].sort());
    }
  });

  it('aprovar registra quem aprovou — era o que faltava no painel admin', () => {
    const patch = patchAprovar('aprovador-123');
    expect(patch.status).toBe('aprovada');
    expect(patch.aprovado_por).toBe('aprovador-123');
    expect(patch.aprovado_em).not.toBeNull();
  });

  it('aprovar apaga o motivo da rejeição anterior', () => {
    expect(patchAprovar('user-1').motivo_rejeicao).toBeNull();
  });

  it('rejeitar apaga a aprovação anterior, para não sobrar rastro contraditório', () => {
    const patch = patchRejeitar('documentação pendente');
    expect(patch.status).toBe('rejeitada');
    expect(patch.motivo_rejeicao).toBe('documentação pendente');
    expect(patch.aprovado_por).toBeNull();
    expect(patch.aprovado_em).toBeNull();
  });

  it('reenviar para aprovação zera qualquer parecer anterior', () => {
    const patch = patchEnviarParaAprovacao();
    expect(patch.status).toBe('aguardando_aprovacao');
    expect(patch.aprovado_por).toBeNull();
    expect(patch.aprovado_em).toBeNull();
    expect(patch.motivo_rejeicao).toBeNull();
  });

  it('ciclo rejeitada → reenviada → aprovada não deixa resíduo da rejeição', () => {
    // Simula a linha do banco recebendo os patches em sequência.
    let linha: Record<string, unknown> = { id: 'sim-1' };
    linha = { ...linha, ...patchRejeitar('renda insuficiente') };
    expect(linha.motivo_rejeicao).toBe('renda insuficiente');

    linha = { ...linha, ...patchEnviarParaAprovacao() };
    linha = { ...linha, ...patchAprovar('gerente-9') };

    expect(linha.status).toBe('aprovada');
    expect(linha.aprovado_por).toBe('gerente-9');
    expect(linha.motivo_rejeicao).toBeNull();
  });

  it('aprovado_em é uma data ISO válida', () => {
    const { aprovado_em } = patchAprovar('user-1');
    expect(Number.isNaN(Date.parse(aprovado_em as string))).toBe(false);
  });
});
