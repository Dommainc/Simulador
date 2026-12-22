import { describe, it, expect, beforeEach } from 'vitest';
import { agruparPorCliente, lerAgruparPorCliente, salvarAgruparPorCliente } from '@/lib/agruparPorCliente';

const sim = (id: string, nome: string, cpf?: string) => ({
  id, cliente_nome: nome, dados_completos: { clients: [{ full_name: nome, cpf }] },
});

describe('agrupar simulações por cliente', () => {
  it('junta pelo CPF, mesmo com pontuação ou nome escrito diferente', () => {
    const g = agruparPorCliente([
      sim('1', 'Ana Souza', '123.456.789-01'),
      sim('2', 'Bruno Lima', '98765432100'),
      sim('3', 'ANA SOUZA ', '12345678901'),
    ]);
    expect(g.map((x) => x.itens.map((i) => i.id))).toEqual([['1', '3'], ['2']]);
    expect(g[0]).toMatchObject({ nome: 'Ana Souza', cpf: '123.456.789-01' });
  });

  it('sem CPF, junta pelo nome sem acento nem caixa', () => {
    const g = agruparPorCliente([sim('1', 'José da Silva'), sim('2', 'jose  da silva'), sim('3', 'Maria')]);
    expect(g.map((x) => x.itens.length)).toEqual([2, 1]);
    expect(g[0].cpf).toBe('');
  });

  it('mantém a ordem da lista: o grupo fica onde está a primeira simulação dele', () => {
    const g = agruparPorCliente([sim('1', 'B', '2'), sim('2', 'A', '1'), sim('3', 'B', '2')]);
    expect(g.map((x) => x.nome)).toEqual(['B', 'A']);
  });

  it('simulação sem dados completos usa o nome da lista', () => {
    const g = agruparPorCliente([{ id: '1', cliente_nome: 'Carla', dados_completos: null }]);
    expect(g[0]).toMatchObject({ nome: 'Carla', cpf: '' });
  });
});

describe('preferência de agrupar', () => {
  beforeEach(() => localStorage.clear());

  it('começa desligado e lembra a escolha', () => {
    expect(lerAgruparPorCliente()).toBe(false);
    salvarAgruparPorCliente(true);
    expect(lerAgruparPorCliente()).toBe(true);
  });
});
