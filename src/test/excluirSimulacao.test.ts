import { describe, expect, it } from 'vitest';
import { podeExcluirSimulacao } from '@/lib/excluirSimulacao';

const com = (...perms: string[]) => (p: string) => perms.includes(p);

describe('podeExcluirSimulacao', () => {
  it('administrador exclui qualquer simulação, em qualquer status', () => {
    const admin = com('simulacoes.excluir_de_terceiros');
    for (const status of ['rascunho', 'aguardando_aprovacao', 'aprovada', 'rejeitada', 'cancelada']) {
      expect(podeExcluirSimulacao(admin as any, { user_id: 'outro', status }, 'admin-id')).toBe(true);
    }
  });

  it('autor exclui só o próprio rascunho', () => {
    const nada = com();
    expect(podeExcluirSimulacao(nada as any, { user_id: 'eu', status: 'rascunho' }, 'eu')).toBe(true);
    expect(podeExcluirSimulacao(nada as any, { user_id: 'eu', status: 'aprovada' }, 'eu')).toBe(false);
    expect(podeExcluirSimulacao(nada as any, { user_id: 'eu', status: null }, 'eu')).toBe(true);
  });

  it('quem não é autor nem tem a permissão não exclui, mesmo em rascunho', () => {
    expect(podeExcluirSimulacao(com() as any, { user_id: 'outro', status: 'rascunho' }, 'eu')).toBe(false);
    expect(podeExcluirSimulacao(com() as any, { user_id: 'outro', status: 'rascunho' }, undefined)).toBe(false);
  });
});
