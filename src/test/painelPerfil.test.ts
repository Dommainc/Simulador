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
  safraPorMes,
  tabelaPorEmpreendimento,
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

describe('aprovado neste mês não repete o mesmo cliente na mesma unidade', () => {
  const aprovada = (cpf: string, bloco: string, unidade: string, valor: number, quando = '2026-11-20T10:00:00'): RegistroPainel =>
    reg({
      status: 'aprovada',
      valor_venda: valor,
      aprovado_em: quando,
      dados_completos: {
        clients: [{ cpf, full_name: 'Cliente', isMainProponent: true }],
        property: { empreendimento_id: 'liv', block: bloco, unit: unidade },
      },
    });

  it('o mesmo cliente na mesma unidade conta uma vez só (a aprovação mais recente)', () => {
    const p = painelCorretor([
      aprovada('111', 'BL 1', '101', 300000, '2026-11-05T10:00:00'),
      aprovada('111', 'BL 1', '101', 320000, '2026-11-20T10:00:00'),
    ], agora);
    expect(p.aprovadasNoMes).toEqual({ quantidade: 1, valor: 320000 });
  });

  it('o mesmo cliente em unidades diferentes conta cada uma', () => {
    const p = painelCorretor([aprovada('111', 'BL 1', '101', 300000), aprovada('111', 'BL 1', '102', 310000)], agora);
    expect(p.aprovadasNoMes).toEqual({ quantidade: 2, valor: 610000 });
  });

  it('clientes diferentes contam, mesmo na mesma unidade', () => {
    const p = painelCorretor([aprovada('111', 'BL 1', '101', 300000), aprovada('222', 'BL 1', '101', 300000)], agora);
    expect(p.aprovadasNoMes).toEqual({ quantidade: 2, valor: 600000 });
  });

  it('a visão geral também não repete o mesmo cliente na mesma unidade', () => {
    const v = painelVisaoGeral([
      aprovada('111', 'BL 1', '101', 300000, '2026-11-05T10:00:00'),
      aprovada('111', 'BL 1', '101', 320000, '2026-11-20T10:00:00'),
      aprovada('111', 'BL 1', '102', 310000, '2026-11-21T10:00:00'),
    ], agora);
    expect(v.totalAprovadas).toBe(2);
    expect(v.vgvAprovado).toBe(630000);
    expect(v.porEmpreendimento).toEqual([{ nome: 'LIV', quantidade: 2, valor: 630000 }]);
  });

  it('o mesmo cliente com a mesma unidade em meses diferentes conta só no mês da aprovação mais recente', () => {
    const serie = aprovadasPorMes([
      aprovada('111', 'BL 1', '101', 300000, '2026-10-20T10:00:00'),
      aprovada('111', 'BL 1', '101', 300000, '2026-11-20T10:00:00'),
    ], agora, 2);
    expect(serie.map((m) => m.quantidade)).toEqual([0, 1]);
    expect(painelVisaoGeral([
      aprovada('111', 'BL 1', '101', 300000, '2026-10-20T10:00:00'),
      aprovada('111', 'BL 1', '101', 300000, '2026-11-20T10:00:00'),
    ], agora).totalAprovadas).toBe(1);
  });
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

describe('visão geral no formato do painel de comissões', () => {
  it('safra de 12 meses pela data de criação: simulado e o que disso foi aprovado', () => {
    const s = safraPorMes(
      [
        reg({ created_at: '2026-11-03T10:00:00', status: 'aprovada', valor_venda: 300000 }),
        reg({ created_at: '2026-11-05T10:00:00', status: 'rascunho', valor_venda: 100000 }),
        reg({ created_at: '2025-12-20T10:00:00', status: 'aprovada', valor_venda: 50000 }),
        reg({ created_at: '2025-11-20T10:00:00', status: 'aprovada', valor_venda: 999 }),
      ],
      agora,
    );
    expect(s).toHaveLength(12);
    expect(s[0].chave).toBe('2025-12');
    expect(s[0]).toMatchObject({ simulado: 50000, aprovado: 50000, criadas: 1, aprovadas: 1, atual: false });
    expect(s[11]).toMatchObject({ chave: '2026-11', simulado: 400000, aprovado: 300000, criadas: 2, aprovadas: 1, atual: true });
  });

  it('tabela por empreendimento com funil e valores, maior valor aprovado primeiro', () => {
    const t = tabelaPorEmpreendimento([
      reg({ empreendimento: 'LIV', status: 'aprovada', valor_venda: 200000 }),
      reg({ empreendimento: 'LIV', status: 'rejeitada' }),
      reg({ empreendimento: 'Seleto', status: 'aprovada', valor_venda: 700000 }),
      reg({ empreendimento: 'Seleto', status: 'aguardando_aprovacao', valor_venda: 400000 }),
      reg({ empreendimento: null }),
    ]);
    expect(t.map((l) => l.nome)).toEqual(['Seleto', 'LIV', '—']);
    expect(t[0]).toMatchObject({ total: 2, aguardando: 1, aprovadas: 1, valorAprovado: 700000, valorAguardando: 400000, taxaAprovacao: 100 });
    expect(t[1]).toMatchObject({ aprovadas: 1, rejeitadas: 1, taxaAprovacao: 50 });
  });

  it('cartões: aguardando, em correção e rascunhos com quantidade e valor', () => {
    const p = painelVisaoGeral([
      reg({ status: 'aguardando_aprovacao', valor_venda: 100 }),
      reg({ status: 'aguardando_aprovacao', valor_venda: 200 }),
      reg({ status: 'rejeitada', valor_venda: 50 }),
      reg({ status: '', valor_venda: 10 }),
    ]);
    expect(p.aguardando).toEqual({ quantidade: 2, valor: 300 });
    expect(p.rejeitadas).toEqual({ quantidade: 1, valor: 50 });
    expect(p.rascunhos).toEqual({ quantidade: 1, valor: 10 });
    expect(p.totalAprovadas).toBe(0);
  });
});
