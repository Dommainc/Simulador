import { describe, it, expect } from 'vitest';
import { montarReserva, idReservaInterno, type EntradaReserva } from '@/lib/reservaCv';

/** Exemplo do desenho: venda 400 mil, ato 30 mil (20 mil de documentação), 70 parcelas de 1.000. */
const linhas = (valores: number[]) =>
  valores.map((v, i) => ({
    month: i + 1,
    date: `2027-${String(((i) % 12) + 1).padStart(2, '0')}-15`,
    proSolutoPayment: 0,
    manualProSoluto: v,
  }));

const base = (sobre: Partial<EntradaReserva> = {}, dados: Record<string, unknown> = {}): EntradaReserva => ({
  simulacao: {
    id: 'sim-1',
    status: 'aprovada',
    dados_completos: {
      clients: [{ full_name: 'Maria', isMainProponent: true }],
      property: { sale_value: 400000, appraisal_value: 400000, block: 'BL 01', unit: '210' },
      approval_letter: { financed_value: 280000, subsidy: 20000, fgts: 15000 },
      simulation_params: { discount: 5000, entry_ato: 30000, has_documentation: true, simulation_start_date: '2027-01-01' },
      flow: linhas(Array(70).fill(1000)),
      ...dados,
    },
  },
  config: { idtabela: 55, idtipovenda: 3 },
  precadastro: { idpessoa_cv: 9001 },
  corretor: { idcorretor_cv: 321 },
  unidadeCv: { idempreendimento: 77, idunidade: 1210, status: 'disponivel' },
  assinaturaCompleta: true,
  ...sobre,
});

const tipos = (r: ReturnType<typeof montarReserva>) => r.series.map((s) => `${s.tipo}:${s.quantidade}x${s.valor}`);

describe('montarReserva: séries do fluxo', () => {
  it('exemplo completo: ato sem a documentação, documentação, 70 parcelas, financiamento, FGTS e subsídio', () => {
    const r = montarReserva(base());
    expect(r.bloqueios).toEqual([]);
    expect(r.ok).toBe(true);
    expect(tipos(r)).toEqual([
      'Ato:1x10000',
      'Parcela Mensal:1x20000', // documentação
      'Parcela Mensal:70x1000',
      'Financiamento:1x280000',
      'FGTS:1x15000',
      'Subsídio:1x20000',
      'Desconto:1x5000',
    ]);
  });

  it('a soma das séries que o cliente paga fecha com venda − desconto + documentação; gerenciais não somam', () => {
    const r = montarReserva(base());
    expect(r.resumo.totalPago).toBe(415000);
    expect(r.resumo.esperado).toBe(415000);
    expect(r.series.filter((s) => s.gerencial).map((s) => s.tipo)).toEqual(['Desconto']);
  });

  it('meses seguidos com valor igual viram uma série; parcela isolada de valor diferente vira Intermediária', () => {
    const valores = Array(24).fill(1000);
    valores[11] = 5000; // mês 12
    valores[23] = 5000; // mês 24
    // Pró-soluto de 22 × 1.000 + 2 × 5.000 = 32.000: o ato de 68.000 deixa exatamente isso a parcelar.
    const r = montarReserva(
      base({}, {
        flow: linhas(valores),
        simulation_params: { discount: 5000, entry_ato: 68000, has_documentation: true, simulation_start_date: '2027-01-01' },
      }),
    );
    expect(r.bloqueios).toEqual([]);
    expect(tipos(r)).toContain('Intermediária:1x5000');
    expect(r.series.filter((s) => s.tipo === 'Intermediária')).toHaveLength(2);
    // As mensalidades ficam divididas em volta dos reforços: 11 + 11.
    expect(r.series.filter((s) => s.tipo === 'Parcela Mensal' && s.valor === 1000).map((s) => s.quantidade)).toEqual([11, 11]);
  });

  it('se não há mensalidade (só parcelas isoladas), tudo vai como Parcela Mensal', () => {
    const r = montarReserva(
      base({}, {
        flow: [
          { month: 1, date: '2027-01-15', proSolutoPayment: 0, manualProSoluto: 20000 },
          { month: 3, date: '2027-03-15', proSolutoPayment: 0, manualProSoluto: 30000 },
          { month: 6, date: '2027-06-15', proSolutoPayment: 0, manualProSoluto: 20000 },
        ],
      }),
    );
    expect(r.series.filter((s) => s.tipo === 'Intermediária')).toHaveLength(0);
  });

  it('a primeira parcela de cada série leva a data do mês em que começa', () => {
    const r = montarReserva(base());
    const mensal = r.series.find((s) => s.tipo === 'Parcela Mensal' && s.quantidade === 70)!;
    expect(mensal.dataInicial).toBe('2027-01-15');
  });

  it('Bônus: só existe quando a venda é MENOR que a avaliação, vale a diferença e não soma', () => {
    // A documentação passa a ser 5% de 420.000 = 21.000, então sobram 71.000 a parcelar.
    const r = montarReserva(
      base({}, { property: { sale_value: 400000, appraisal_value: 420000, block: 'BL 01', unit: '210' }, flow: linhas(Array(71).fill(1000)) }),
    );
    const bonus = r.series.find((s) => s.tipo === 'Bônus');
    expect(bonus).toMatchObject({ gerencial: true, valor: 20000, quantidade: 1 });
    expect(r.bloqueios).toEqual([]);
    expect(r.resumo.totalPago).toBe(r.resumo.esperado);
  });

  it('sem Bônus quando a venda é igual ou maior que a avaliação', () => {
    expect(montarReserva(base()).series.some((s) => s.tipo === 'Bônus')).toBe(false);
    const maior = montarReserva(base({}, { property: { sale_value: 400000, appraisal_value: 380000, block: 'BL 01', unit: '210' } }));
    expect(maior.series.some((s) => s.tipo === 'Bônus')).toBe(false);
  });

  it('sem documentação, o ato vai inteiro e não há série de documentação', () => {
    const r = montarReserva(
      base({}, {
        simulation_params: { discount: 5000, entry_ato: 30000, has_documentation: false, simulation_start_date: '2027-01-01' },
        flow: linhas(Array(50).fill(1000)), // sem documentação sobram 50.000 a parcelar
      }),
    );
    expect(tipos(r).slice(0, 2)).toEqual(['Ato:1x30000', 'Parcela Mensal:50x1000']);
    expect(r.ok).toBe(true);
  });

  it('venda direta (sem financiamento, FGTS nem subsídio) não gera essas séries', () => {
    const r = montarReserva(
      base({}, {
        property: { sale_value: 300000, appraisal_value: 300000, block: 'BL 01', unit: '210' },
        approval_letter: { financed_value: 0, subsidy: 0, fgts: 0 },
        simulation_params: { discount: 10000, entry_ato: 116000, has_documentation: false, tipo_venda: 'direta', simulation_start_date: '2027-01-01' },
        flow: linhas(Array(48).fill(3625)),
      }),
    );
    expect(r.bloqueios).toEqual([]);
    expect(r.series.map((s) => s.tipo)).toEqual(['Ato', 'Parcela Mensal', 'Desconto']);
    expect(r.resumo.totalPago).toBe(290000);
  });
});

describe('montarReserva: bloqueios (cada um com mensagem em português)', () => {
  const motivos = (e: EntradaReserva) => montarReserva(e).bloqueios.join(' | ');

  it('simulação não aprovada', () => {
    const e = base();
    e.simulacao.status = 'aguardando_aprovacao';
    expect(motivos(e)).toMatch(/aprovada/i);
  });

  it('assinatura não concluída por todos', () => {
    expect(motivos(base({ assinaturaCompleta: false }))).toMatch(/assinatura/i);
  });

  it('empreendimento sem tabela de preço ou sem tipo de venda do CV', () => {
    expect(motivos(base({ config: { idtabela: null, idtipovenda: 3 } }))).toMatch(/tabela de preço/i);
    expect(motivos(base({ config: { idtabela: 55, idtipovenda: null } }))).toMatch(/tipo de venda/i);
  });

  it('pré-cadastro ausente ou sem identificador da pessoa no CV', () => {
    expect(motivos(base({ precadastro: null }))).toMatch(/pré-cadastro/i);
    expect(motivos(base({ precadastro: { idpessoa_cv: null } }))).toMatch(/pessoa/i);
  });

  it('corretor sem identificador no CV', () => {
    expect(motivos(base({ corretor: { idcorretor_cv: null } }))).toMatch(/corretor/i);
  });

  it('unidade não localizada ou não disponível no CV', () => {
    expect(motivos(base({ unidadeCv: null }))).toMatch(/unidade/i);
    expect(motivos(base({ unidadeCv: { idempreendimento: 77, idunidade: 1210, status: 'reservada' } }))).toMatch(/"reservada" no CV.*não pode ser reservada/i);
  });

  it('unidade vendida ou bloqueada no CV barra a reserva, dizendo a situação do CV', () => {
    const vendida = montarReserva(base({ unidadeCv: { idempreendimento: 77, idunidade: 1210, status: 'Vendida', situacao: 'Vendida' } }));
    expect(vendida.ok).toBe(false);
    expect(vendida.bloqueios.join(' ')).toContain('"Vendida" no CV');
    const bloqueada = montarReserva(base({ unidadeCv: { idempreendimento: 77, idunidade: 1210, status: 'Bloqueada', situacao: 'Bloqueada' } }));
    expect(bloqueada.ok).toBe(false);
    expect(bloqueada.bloqueios.join(' ')).toContain('"Bloqueada" no CV');
  });

  it('soma que não fecha: mostra os dois valores e bloqueia', () => {
    const r = montarReserva(base({}, { flow: linhas(Array(60).fill(1000)) })); // faltam 10.000
    expect(r.ok).toBe(false);
    expect(r.resumo.totalPago).toBe(405000);
    expect(r.resumo.esperado).toBe(415000);
    expect(r.bloqueios.join(' ')).toMatch(/não fecha/i);
  });

  it('ato menor que a documentação: bloqueia em vez de enviar ato negativo', () => {
    const r = montarReserva(
      base({}, { simulation_params: { discount: 5000, entry_ato: 15000, has_documentation: true, simulation_start_date: '2027-01-01' } }),
    );
    expect(r.bloqueios.join(' ')).toMatch(/ato.*documentação/i);
  });

  it('quando bloqueado, ainda devolve o que seria enviado (para o modo de simulação mostrar)', () => {
    const r = montarReserva(base({ config: { idtabela: null, idtipovenda: null } }));
    expect(r.ok).toBe(false);
    expect(r.series.length).toBeGreaterThan(0);
  });
});

describe('montarReserva: corpo da reserva e identificador próprio', () => {
  it('o corpo leva cliente, empreendimento, unidade, corretor, tipo de venda, tabela e o identificador próprio', () => {
    const r = montarReserva(base());
    expect(r.corpo).toMatchObject({
      idpessoa_cv: 9001,
      idempreendimento: 77,
      idunidade: 1210,
      idcorretor: 321,
      idtipovenda: 3,
      idtabela: 55,
      idreserva_int: idReservaInterno('sim-1'),
    });
  });

  it('o identificador próprio é estável: a mesma simulação sempre gera o mesmo', () => {
    expect(idReservaInterno('abc')).toBe(idReservaInterno('abc'));
    expect(idReservaInterno('abc')).not.toBe(idReservaInterno('abd'));
  });

  it('o segundo proponente vai como associado', () => {
    const r = montarReserva(
      base({}, {
        clients: [
          { full_name: 'Maria', cpf: '111', isMainProponent: true },
          { full_name: 'João', cpf: '222', vinculo: 'Cônjuge' },
        ],
      }),
    );
    expect(r.corpo.associados).toEqual([{ nome: 'João', cpf: '222', vinculo: 'Cônjuge' }]);
  });
});
