import { describe, it, expect } from 'vitest';
import {
  calcularAndamento, comEspera, dataDoCv, LimiteDoCv, limitouConsultas, juntarSituacoes, lerTudo, novaReferencia, precisaAtualizar, sincronizarAndamento,
  type ConfigAndamento, type LerPagina, type SimulacaoComPre,
} from '../../supabase/functions/_shared/andamentoCv';

const sim = (id: string, precadastro: string, extra: Partial<SimulacaoComPre> = {}): SimulacaoComPre => ({
  id, precadastro, cv_etapa: null, cv_etapa_em: null, cv_idreserva: null, cv_vendido_em: null, ...extra,
});

// Respostas de exemplo no formato do CVDW (campos conferidos no CV em 18/12/2026).
const pre2057 = { idprecadastro: 2057, idsituacao: 2, situacao: 'Análise do Correspondente', data_ultima_alteracao_situacao: '2026-12-15 11:33:40', referencia_data: '2026-12-15 11:33:40' };
const reserva1266 = {
  idreserva: 1266, idprecadastro: 2948, idsituacao: 3, situacao: 'Vendida', data_venda: '2026-12-08 08:26:52',
  data_ultima_alteracao_situacao: '2026-12-10 16:03:57', referencia_data: '2026-12-10 16:03:58',
};

describe('andamento no CV: datas', () => {
  it('lê a data do CV como horário de Brasília', () => {
    expect(dataDoCv('2026-12-10 16:03:57')).toBe('2026-12-10T19:03:57.000Z');
    expect(dataDoCv('2026-12-10')).toBe('2026-12-10T03:00:00.000Z');
    expect(dataDoCv('')).toBeNull();
    expect(dataDoCv(null)).toBeNull();
    expect(dataDoCv('0000-00-00 00:00:00')).toBeNull();
  });
});

describe('andamento no CV: etapa de cada simulação', () => {
  it('sem reserva, mostra a situação do pré-cadastro', () => {
    const [a] = calcularAndamento([sim('s1', '2057')], [pre2057], [], [3]);
    expect(a).toMatchObject({ id: 's1', cv_etapa: 'Análise do Correspondente', cv_etapa_em: '2026-12-15T14:33:40.000Z', cv_idreserva: null, cv_vendido_em: null });
  });

  it('com reserva, mostra a da reserva e grava a venda pela data da venda', () => {
    const [a] = calcularAndamento([sim('s1', '2948')], [{ ...pre2057, idprecadastro: 2948, situacao: 'Em Reserva' }], [reserva1266], [3]);
    expect(a).toMatchObject({ cv_etapa: 'Vendida', cv_idreserva: 1266, cv_vendido_em: '2026-12-08T11:26:52.000Z' });
  });

  it('a data da venda não muda depois de gravada, nem com distrato', () => {
    const antes = sim('s1', '2948', { cv_etapa: 'Vendida', cv_idreserva: 1266, cv_vendido_em: '2026-12-08T11:26:52.000Z' });
    const [a] = calcularAndamento([antes], [], [{ ...reserva1266, idsituacao: 13, situacao: 'Distrato', data_ultima_alteracao_situacao: '2026-12-20 10:00:00' }], [3]);
    expect(a).toMatchObject({ cv_etapa: 'Distrato', cv_vendido_em: '2026-12-08T11:26:52.000Z' });
  });

  it('situação fora da lista de venda não marca venda', () => {
    const [a] = calcularAndamento([sim('s1', '2948')], [], [{ ...reserva1266, idsituacao: 27, situacao: 'PCV Enviada' }], [3]);
    expect(a.cv_vendido_em).toBeNull();
  });

  it('usa as situações de venda escolhidas no painel', () => {
    const [a] = calcularAndamento([sim('s1', '2948')], [], [{ ...reserva1266, idsituacao: 27, situacao: 'PCV Enviada', data_venda: null }], [3, 27]);
    expect(a.cv_vendido_em).toBe('2026-12-10T19:03:57.000Z');
  });

  it('com várias reservas no mesmo pré-cadastro, vale a mais recente', () => {
    const velha = { ...reserva1266, idreserva: 900, idsituacao: 4, situacao: 'Cancelada' };
    const [a] = calcularAndamento([sim('s1', '2948')], [], [reserva1266, velha], [3]);
    expect(a).toMatchObject({ cv_idreserva: 1266, cv_etapa: 'Vendida' });
  });

  it('com reserva já gravada, uma mudança só do pré-cadastro não troca a etapa', () => {
    const antes = sim('s1', '2948', { cv_etapa: 'Nova Reserva', cv_idreserva: 1266 });
    expect(calcularAndamento([antes], [{ ...pre2057, idprecadastro: 2948 }], [], [3])).toEqual([]);
  });

  it('não devolve quem não mudou nem quem não veio na leitura', () => {
    const igual = sim('s1', '2057', { cv_etapa: 'Análise do Correspondente', cv_etapa_em: '2026-12-15T14:33:40.000Z' });
    expect(calcularAndamento([igual, sim('s2', '9999')], [pre2057], [], [3])).toEqual([]);
  });
});

describe('andamento no CV: leitura e referência', () => {
  it('lê todas as páginas', async () => {
    const ler: LerPagina = async <T,>(_c: string, pagina: number) => ({ dados: [{ p: pagina }] as unknown as T[], total_de_paginas: 3 });
    expect(await lerTudo(ler, '/reservas', null)).toEqual([{ p: 1 }, { p: 2 }, { p: 3 }]);
  });

  it('a referência anda para a maior data lida', () => {
    expect(novaReferencia([{ referencia_data: '2026-12-10 16:03:58' }, { referencia_data: '2026-12-15 11:33:40' }], '2026-12-01 00:00:00')).toBe('2026-12-15 11:33:40');
    expect(novaReferencia([], '2026-12-01 00:00:00')).toBe('2026-12-01 00:00:00');
  });

  it('junta as situações de reserva conhecidas', () => {
    expect(juntarSituacoes([{ id: 4, nome: 'Cancelada' }], [reserva1266])).toEqual([{ id: 4, nome: 'Cancelada' }, { id: 3, nome: 'Vendida' }]);
  });

  it('atualiza pela tela só depois de 30 minutos', () => {
    const agora = new Date('2026-12-18T12:00:00Z');
    expect(precisaAtualizar(null, agora)).toBe(true);
    expect(precisaAtualizar('2026-12-18T11:45:00Z', agora)).toBe(false);
    expect(precisaAtualizar('2026-12-18T11:29:00Z', agora)).toBe(true);
  });
});

describe('andamento no CV: limite de consultas', () => {
  const vazia = { dados: [], total_de_paginas: 1 };

  it('espera e tenta de novo quando o CV limita', async () => {
    const esperas: number[] = [];
    let n = 0;
    const ler = comEspera(async () => { if (++n < 3) throw new LimiteDoCv('429'); return vazia; }, async (ms) => { esperas.push(ms); });
    await expect(ler('/precadastros', 1, null)).resolves.toEqual(vazia);
    expect(esperas).toEqual([10_000, 25_000]);
  });

  it('as esperas valem para a rodada toda e depois desiste', async () => {
    let n = 0;
    const ler = comEspera(async () => { n++; throw new LimiteDoCv('429'); }, async () => {}, [1, 1]);
    await expect(ler('/precadastros', 1, null)).rejects.toThrow('429');
    expect(n).toBe(3);
    await expect(ler('/reservas', 1, null)).rejects.toThrow('429');
    expect(n).toBe(4);
  });

  it('não repete outros erros', async () => {
    let n = 0;
    const ler = comEspera(async () => { n++; throw new Error('CV respondeu 500'); }, async () => {});
    await expect(ler('/reservas', 1, null)).rejects.toThrow('500');
    expect(n).toBe(1);
  });

  it('reconhece o limite pelo código ou pelo texto', () => {
    expect(limitouConsultas(429, '')).toBe(true);
    expect(limitouConsultas(403, 'Too many requests')).toBe(true);
    expect(limitouConsultas(200, 'too many requests')).toBe(false);
  });

  it('depois de uma falha, libera nova tentativa em 3 minutos', () => {
    const agora = new Date('2026-12-18T12:00:00Z');
    expect(precisaAtualizar('2026-12-18T11:58:00Z', agora, 'CV respondeu 429')).toBe(false);
    expect(precisaAtualizar('2026-12-18T11:57:00Z', agora, 'CV respondeu 429')).toBe(true);
    expect(precisaAtualizar('2026-12-18T11:57:00Z', agora, null)).toBe(false);
  });
});

describe('andamento no CV: rodada completa', () => {
  const cfg: ConfigAndamento = { situacoes_venda: [3], situacoes_conhecidas: [], ref_precadastros: null, ref_reservas: null };

  it('grava as mudanças, marca as consultadas e avança a referência', async () => {
    const gravadas: unknown[] = [];
    const consultadas: string[][] = [];
    const configs: unknown[] = [];
    const ler: LerPagina = async <T,>(c: string) => ({ dados: (c === '/reservas' ? [reserva1266] : [pre2057]) as unknown as T[], total_de_paginas: 1 });
    const r = await sincronizarAndamento({
      ler,
      config: async () => cfg,
      simulacoes: async () => [sim('a', '2948'), sim('b', '2057', { cv_etapa: 'Análise do Correspondente', cv_etapa_em: '2026-12-15T14:33:40.000Z' }), sim('c', '1')],
      gravar: async (a) => { gravadas.push(...a); },
      marcarConsultadas: async (ids) => { consultadas.push(ids); },
      gravarConfig: async (c) => { configs.push(c); },
      agora: () => new Date('2026-12-18T12:00:00Z'),
    });
    expect(r).toEqual({ precadastrosLidos: 1, reservasLidas: 1, simulacoesAtualizadas: 1, novasVendas: 1 });
    expect(gravadas).toHaveLength(1);
    expect(consultadas).toEqual([['b']]);
    expect(configs[0]).toMatchObject({ ref_reservas: '2026-12-10 16:03:58', ref_precadastros: '2026-12-15 11:33:40', ultimo_erro: null });
  });

  it('falha de leitura não grava nada nas simulações nem avança a referência', async () => {
    const configs: Record<string, unknown>[] = [];
    let gravou = false;
    await expect(sincronizarAndamento({
      ler: async () => { throw new Error('CV fora do ar'); },
      config: async () => cfg,
      simulacoes: async () => [sim('a', '2948')],
      gravar: async () => { gravou = true; },
      marcarConsultadas: async () => { gravou = true; },
      gravarConfig: async (c) => { configs.push(c); },
    })).rejects.toThrow('CV fora do ar');
    expect(gravou).toBe(false);
    expect(configs[0]).toMatchObject({ ultimo_erro: 'CV fora do ar' });
    expect(configs[0]).not.toHaveProperty('ref_reservas');
  });
});
