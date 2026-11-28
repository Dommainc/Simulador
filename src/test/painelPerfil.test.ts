import { describe, it, expect } from 'vitest';
import {
  abasDoPainel,
  aprovadasPorMes,
  variacao,
  variacaoDoMes,
  funilDeSimulacoes,
  painelCorretor,
  painelGerente,
  painelVisaoGeral,
  type RegistroPainel,
} from '@/lib/painelPerfil';

const agora = new Date('2026-11-27T12:00:00');

const reg = (sobre: Partial<RegistroPainel> = {}): RegistroPainel => ({
  status: 'rascunho',
  user_id: 'c1',
  corretor_user_id: null,
  empreendimento: 'LIV',
  valor_venda: 300000,
  created_at: '2026-11-10T10:00:00',
  aprovado_em: null,
  ...sobre,
});

describe('abas do painel por perfil', () => {
  it('cada alcance de simulações tem a sua aba', () => {
    expect(abasDoPainel('proprias')).toEqual([{ chave: 'corretor', rotulo: 'Meu painel' }]);
    expect(abasDoPainel('time')).toEqual([{ chave: 'gerente', rotulo: 'Meu time' }]);
    expect(abasDoPainel('todas')).toEqual([{ chave: 'geral', rotulo: 'Visão geral' }]);
  });
});

describe('funil', () => {
  it('conta criadas, enviadas, aprovadas, rejeitadas e a taxa de aprovação', () => {
    const f = funilDeSimulacoes([
      reg({ status: 'rascunho' }),
      reg({ status: 'aguardando_aprovacao' }),
      reg({ status: 'aprovada' }),
      reg({ status: 'aprovada' }),
      reg({ status: 'aprovada' }),
      reg({ status: 'rejeitada' }),
    ]);
    expect(f).toMatchObject({ criadas: 6, enviadas: 5, aguardando: 1, aprovadas: 3, rejeitadas: 1, taxaAprovacao: 75 });
  });

  it('sem nenhuma decisão ainda, a taxa é nula', () => {
    expect(funilDeSimulacoes([reg({ status: 'aguardando_aprovacao' })]).taxaAprovacao).toBeNull();
  });

  it('status vazio vale como rascunho', () => {
    expect(funilDeSimulacoes([reg({ status: '' })]).rascunhos).toBe(1);
  });
});

describe('série mensal e variação', () => {
  const regs = [
    reg({ status: 'aprovada', aprovado_em: '2026-11-05T09:00:00', valor_venda: 300000 }),
    reg({ status: 'aprovada', aprovado_em: '2026-10-12T09:00:00', valor_venda: 200000 }),
    reg({ status: 'aprovada', aprovado_em: '2026-10-20T09:00:00', valor_venda: 100000 }),
    reg({ status: 'aprovada', aprovado_em: '2026-06-02T09:00:00', valor_venda: 50000 }),
    reg({ status: 'rejeitada', aprovado_em: '2026-11-06T09:00:00', valor_venda: 999 }),
  ];

  it('seis meses até o atual, em ordem, só com aprovadas', () => {
    const p = aprovadasPorMes(regs, agora);
    expect(p.map((x) => x.rotulo)).toEqual(['jun', 'jul', 'ago', 'set', 'out', 'nov']);
    expect(p[0]).toMatchObject({ quantidade: 1, valor: 50000, atual: false });
    expect(p[4]).toMatchObject({ quantidade: 2, valor: 300000 });
    expect(p[5]).toMatchObject({ quantidade: 1, valor: 300000, atual: true, chave: '2026-11' });
  });

  it('atravessa a virada do ano', () => {
    const p = aprovadasPorMes([], new Date('2027-02-10T12:00:00'));
    expect(p.map((x) => x.chave)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('variação contra o mês anterior; sem base não há percentual', () => {
    expect(variacao(150, 100)).toEqual({ direcao: 'alta', percentual: 50 });
    expect(variacao(50, 100)).toEqual({ direcao: 'queda', percentual: -50 });
    expect(variacao(100, 100)).toEqual({ direcao: 'igual', percentual: 0 });
    expect(variacao(100, 0)).toEqual({ direcao: 'alta', percentual: null });
    expect(variacao(0, 0)).toEqual({ direcao: 'igual', percentual: null });
    expect(variacaoDoMes(aprovadasPorMes(regs, agora), 'valor')).toEqual({ direcao: 'igual', percentual: 0 });
  });
});

describe('painel do corretor', () => {
  it('pendências e aprovadas do mês (pela data de aprovação)', () => {
    const p = painelCorretor(
      [
        reg({ status: 'rascunho' }),
        reg({ status: 'rejeitada' }),
        reg({ status: 'aprovada', aprovado_em: '2026-11-05T09:00:00', valor_venda: 300000 }),
        reg({ status: 'aprovada', aprovado_em: '2026-11-20T09:00:00', valor_venda: 200000 }),
        reg({ status: 'aprovada', aprovado_em: '2026-10-20T09:00:00', valor_venda: 999999 }),
      ],
      agora,
    );
    expect(p.pendencias).toEqual({ rascunhos: 1, rejeitadas: 1, aguardando: 0 });
    expect(p.aprovadasNoMes).toEqual({ quantidade: 2, valor: 500000 });
  });

  it('empreendimentos em que mais simula, do maior para o menor', () => {
    const p = painelCorretor(
      [reg({ empreendimento: 'LIV' }), reg({ empreendimento: 'Seleto' }), reg({ empreendimento: 'LIV' }), reg({ empreendimento: null })],
      agora,
    );
    expect(p.empreendimentos).toEqual([
      { nome: 'LIV', quantidade: 2 },
      { nome: 'Seleto', quantidade: 1 },
    ]);
  });
});

describe('painel do gerente', () => {
  const nomes = { c1: 'Ana', c2: 'Bruno' };
  const regs = [
    reg({ user_id: 'c1', status: 'aprovada', valor_venda: 300000 }),
    reg({ user_id: 'c1', status: 'rejeitada' }),
    reg({ user_id: 'c2', status: 'aprovada', valor_venda: 100000 }),
    reg({ user_id: 'c2', status: 'aprovada', valor_venda: 150000 }),
    reg({ user_id: 'c2', status: 'aguardando_aprovacao' }),
  ];

  it('desempenho por corretor, com mais aprovadas primeiro', () => {
    const p = painelGerente(regs, nomes);
    expect(p.porCorretor.map((c) => c.nome)).toEqual(['Bruno', 'Ana']);
    expect(p.porCorretor[0]).toMatchObject({ total: 3, aprovadas: 2, aguardando: 1, valorAprovado: 250000, taxaAprovacao: 100 });
    expect(p.porCorretor[1]).toMatchObject({ total: 2, aprovadas: 1, rejeitadas: 1, taxaAprovacao: 50 });
  });

  it('fila de aprovação e funil do time; corretor sem nome vira traço', () => {
    const p = painelGerente([...regs, reg({ user_id: 'x9' })], nomes);
    expect(p.filaDeAprovacao).toBe(1);
    expect(p.funil.criadas).toBe(6);
    expect(p.porCorretor.some((c) => c.nome === '—')).toBe(true);
  });
});

describe('visão geral', () => {
  it('VGV aprovado, por empreendimento e cancelamentos', () => {
    const p = painelVisaoGeral([
      reg({ empreendimento: 'LIV', status: 'aprovada', valor_venda: 300000 }),
      reg({ empreendimento: 'LIV', status: 'aprovada', valor_venda: 200000 }),
      reg({ empreendimento: 'Seleto', status: 'aprovada', valor_venda: 700000 }),
      reg({ empreendimento: 'Seleto', status: 'cancelada', valor_venda: 400000 }),
      reg({ empreendimento: 'LIV', status: 'rascunho', valor_venda: 100000 }),
    ]);
    expect(p.vgvAprovado).toBe(1200000);
    expect(p.porEmpreendimento).toEqual([
      { nome: 'Seleto', quantidade: 1, valor: 700000 },
      { nome: 'LIV', quantidade: 2, valor: 500000 },
    ]);
    expect(p.cancelamentos).toBe(1);
  });

  it('valor de venda nulo conta como zero', () => {
    expect(painelVisaoGeral([reg({ status: 'aprovada', valor_venda: null })]).vgvAprovado).toBe(0);
  });
});
