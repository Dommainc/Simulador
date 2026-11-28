import { describe, expect, it, vi } from 'vitest';
import {
  buscarReserva,
  criarReservaCompleta,
  montarCorpoSerie,
  montarCorpoV1,
  sugerirIdseries,
  tabelasUsaveis,
  traduzirErroCv,
  urlBase,
  type CorpoReservaCv,
  type Fetcher,
  type SerieEnvio,
} from '../../supabase/functions/_shared/cvreserva';

const cred = { dominio: 'acme', email: 'a@b.c', token: 'tok-v1', tokenV3: 'tok-v3' };
const corpo: CorpoReservaCv = {
  idreserva_int: 'SIM-1', idpessoa_cv: '256', idempreendimento_cv: '32', idunidade_cv: '14',
  idcorretor_cv: '5', idtipovenda: 2, idtabela: 9,
};
const series: SerieEnvio[] = [
  { tipo: 'Ato', valor: 1000, quantidade: 1, dataInicial: '2027-01-10', gerencial: false },
  { tipo: 'Parcela Mensal', valor: 500, quantidade: 12, dataInicial: null, gerencial: false },
];
const ids = { Ato: 1, 'Parcela Mensal': 2 };

type Chamada = { url: string; init: any };
const resposta = (status: number, corpoRes: unknown = '') => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof corpoRes === 'string' ? corpoRes : JSON.stringify(corpoRes)),
});

function servidor(regras: (c: Chamada, n: number) => ReturnType<typeof resposta>) {
  const chamadas: Chamada[] = [];
  const f: Fetcher = async (url, init) => {
    chamadas.push({ url, init });
    return regras({ url, init }, chamadas.length);
  };
  return { f, chamadas };
}

describe('montagem dos corpos', () => {
  it('v1 usa o formato da documentação, ids numéricos e séries vazias', () => {
    const c = montarCorpoV1(corpo);
    expect(c).toMatchObject({
      idpessoa_cv: 256, idempreendimento_cv: 32, idunidade_cv: 14, idcorretor_cv: 5,
      idreserva_int: 'SIM-1', idtipovenda: 2, idtabela: 9, condicoes: [], associado: {}, espacos_complementares: [],
    });
  });

  it('série usa a data inicial ou o vencimento padrão', () => {
    expect(montarCorpoSerie(series[0], 1, '2027-02-01').vencimento).toBe('2027-01-10');
    expect(montarCorpoSerie(series[1], 2, '2027-02-01').vencimento).toBe('2027-02-01');
    expect(montarCorpoSerie(series[1], 2, '2027-02-01')).toMatchObject({ idserie: 2, quantidade: 12, valor: 500, formaTipoCalculoParcela: 'PD' });
  });

  it('ato é sempre Pix, parcelas são boleto, e nunca calcula juros', () => {
    const ato = montarCorpoSerie(series[0], 11, '2027-02-01');
    const parcela = montarCorpoSerie(series[1], 349, '2027-02-01');
    expect(ato.formaPagamento).toBe('pix');
    expect(parcela.formaPagamento).toBe('boleto');
    for (const c of [ato, parcela]) {
      expect(c).toMatchObject({ jurosCondicao: 'NC', possuiJuros: false, possuiCorrecao: false, jurosContrato: 0, jurosFuturo: 0 });
    }
  });

  it('urlBase aceita subdomínio, host e URL', () => {
    expect(urlBase('acme')).toBe('https://acme.cvcrm.com.br');
    expect(urlBase('acme.cvcrm.com.br')).toBe('https://acme.cvcrm.com.br');
    expect(urlBase('https://acme.cvcrm.com.br/')).toBe('https://acme.cvcrm.com.br');
  });

  it('traduz o erro do CV em português', () => {
    expect(traduzirErroCv(422, '{"mensagem":"unidade indisponível"}')).toBe('O CV recusou os dados enviados. unidade indisponível');
    expect(traduzirErroCv(401, '')).toContain('credenciais');
  });
});

describe('parâmetros e tabelas de preço', () => {
  it('forma de pagamento e juros vêm dos parâmetros, com o padrão da Domma como reserva', () => {
    const c = montarCorpoSerie(series[1], 349, '2027-02-01', { formaPorTipo: { 'Parcela Mensal': 'pix' }, jurosCondicao: 'AB' });
    expect(c).toMatchObject({ formaPagamento: 'pix', jurosCondicao: 'AB' });
    expect(montarCorpoSerie(series[0], 11, '2027-02-01', { formaPorTipo: {} }).formaPagamento).toBe('pix');
    expect(montarCorpoSerie(series[1], 349, '2027-02-01', { jurosCondicao: '' }).jurosCondicao).toBe('NC');
  });

  it('só aceita tabela aprovada, ativa, vigente hoje e visível ao corretor/imobiliária', () => {
    const base = { nome: 'x', aprovado: true, ativoPainel: true, dataVigenciaDe: '2026-01-01', dataVigenciaAte: '2027-12-31', esconderTabelaCorretor: false, esconderTabelaImobiliaria: false, maximoParcelas: 100 };
    const tabelas = [
      { ...base, idtabela: 1 },
      { ...base, idtabela: 2, aprovado: false },
      { ...base, idtabela: 3, ativoPainel: false },
      { ...base, idtabela: 4, dataVigenciaAte: '2026-06-30' },
      { ...base, idtabela: 5, dataVigenciaDe: '2027-03-01' },
      { ...base, idtabela: 6, esconderTabelaCorretor: true },
      { ...base, idtabela: 7, esconderTabelaImobiliaria: true },
      { ...base, idtabela: 8, dataVigenciaDe: null, dataVigenciaAte: null },
    ];
    expect(tabelasUsaveis(tabelas, '2026-11-27').map((t) => t.idtabela)).toEqual([1, 8]);
  });
});

describe('catálogo de séries', () => {
  const catalogo = [
    { idserie: 11, nome: 'Ato', sigla: 'AT', tipo_serie: 'Ato' },
    { idserie: 349, nome: 'Parcela Mensal', sigla: 'PL', tipo_serie: 'Indefinido' },
    { idserie: 21, nome: 'Subsidio', sigla: 'SB', tipo_serie: 'Subsídio' },
    { idserie: 6, nome: 'Intermediária', sigla: 'IT', tipo_serie: 'Indefinido' },
    { idserie: 300, nome: 'Bônus', sigla: 'B1', tipo_serie: '' },
    { idserie: 301, nome: 'bonus', sigla: 'B2', tipo_serie: '' },
  ];
  it('sugere pelo nome igual (sem acento nem caixa) e não adivinha quando há dúvida ou nada', () => {
    expect(sugerirIdseries(catalogo, ['Ato', 'Parcela Mensal', 'Subsídio', 'Intermediária', 'Bônus', 'FGTS'])).toEqual({
      Ato: 11, 'Parcela Mensal': 349, Subsídio: 21, Intermediária: 6,
      Bônus: null, // dois nomes iguais: não escolhe
      FGTS: null,  // não existe
    });
  });
});

describe('criarReservaCompleta', () => {
  it('não reenvia série que o CV já tem lançada (queda entre o envio e o registro)', async () => {
    const s = servidor((c) => {
      if (c.url.includes('?idreserva_int=')) return resposta(200, { reservas: [{ idreserva_int: 'SIM-1', idreserva: 777 }] });
      if (c.init.method === 'GET' && c.url.includes('/condicoes')) return resposta(200, { data: [{ idreservascondicoes: 1, idserie: 1, quantidade: 1, valor: 1000 }] });
      return resposta(200, { codigo: 200 });
    });
    const r = await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {} });
    expect(r.status).toBe('concluida');
    const posts = s.chamadas.filter((c) => c.init.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0].init.body).idserie).toBe(2);
  });

  const ok = (extra?: (c: Chamada) => ReturnType<typeof resposta> | null) =>
    servidor((c) => {
      const custom = extra?.(c);
      if (custom) return custom;
      if (c.url.includes('/api/v1/comercial/reservas?')) return resposta(200, { reservas: [{ idreserva_int: 'SIM-1', idreserva: 777 }] });
      if (c.url.endsWith('/api/v1/comercial/reservas')) return resposta(200, { codigo: 200, mensagem: 'ok' });
      return resposta(200, { codigo: 200 });
    });

  it('procura antes, cria, descobre o ID e cria as séries em ordem com a autenticação certa', async () => {
    let criada = false;
    const s = servidor((c) => {
      if (c.url.includes('?idreserva_int=')) return criada ? resposta(200, { reservas: [{ idreserva_int: 'SIM-1', idreserva: 777 }] }) : resposta(204);
      if (c.url.endsWith('/api/v1/comercial/reservas')) { criada = true; return resposta(200, { codigo: 200 }); }
      return resposta(200, { codigo: 200 });
    });
    const r = await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {} });
    expect(r.status).toBe('concluida');
    expect(r.idReserva).toBe('777');
    expect(r.seriesCriadas).toEqual([0, 1]);
    const seq = s.chamadas.map((c) => `${c.init.method} ${c.url.replace('https://acme.cvcrm.com.br', '')}`);
    expect(seq).toEqual([
      // Procura antes (duas grafias do filtro, porque o nome não está confirmado)...
      'GET /api/v1/comercial/reservas?idreserva_int=SIM-1',
      'GET /api/v1/comercial/reservas?idreservaInt=SIM-1',
      // ...só então cria, descobre o ID e manda as séries.
      'POST /api/v1/comercial/reservas',
      'GET /api/v1/comercial/reservas?idreserva_int=SIM-1',
      // Antes das séries, confere o que o CV já tem lançado.
      'GET /api/v3/comercial/reservas/777/condicoes?registros_por_pagina=500',
      'POST /api/v3/comercial/reservas/777/condicoes',
      'POST /api/v3/comercial/reservas/777/condicoes',
    ]);
    expect(s.chamadas[2].init.headers).toMatchObject({ email: 'a@b.c', token: 'tok-v1' });
    expect(s.chamadas[5].init.headers).toMatchObject({ Authorization: 'Bearer tok-v3' });
    expect(JSON.parse(s.chamadas[5].init.body).idserie).toBe(1);
  });

  it('se a reserva já existe, não cria de novo e só manda as séries', async () => {
    const s = ok();
    const r = await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {} });
    expect(r.status).toBe('concluida');
    expect(s.chamadas.some((c) => c.init.method === 'POST' && c.url.endsWith('/api/v1/comercial/reservas'))).toBe(false);
  });

  it('só aceita como reserva o item com o MESMO idreserva_int', async () => {
    const f: Fetcher = async (url) =>
      url.includes('?') ? resposta(200, { reservas: [{ idreserva_int: 'OUTRA', idreserva: 1 }] }) : resposta(200, {});
    expect(await buscarReserva(cred, 'SIM-1', f)).toBeNull();
  });

  it('falha numa série: guarda o andamento e a nova tentativa continua da que faltou, sem duplicar', async () => {
    let falhar = true;
    const estados: string[] = [];
    const s = servidor((c) => {
      if (c.url.includes('?idreserva_int=')) return resposta(200, { reservas: [{ idreserva_int: 'SIM-1', idreserva: 777 }] });
      if (c.url.includes('/condicoes') && JSON.parse(c.init.body).idserie === 2 && falhar) return resposta(422, { mensagem: 'valor inválido' });
      return resposta(200, { codigo: 200 });
    });
    const base = { cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {}, aoProgredir: (e: any) => estados.push(e.status) };
    const r1 = await criarReservaCompleta(base);
    expect(r1.status).toBe('series_pendentes');
    expect(r1.seriesCriadas).toEqual([0]);
    expect(r1.erro).toContain('valor inválido');

    falhar = false;
    const antes = s.chamadas.length;
    const r2 = await criarReservaCompleta({ ...base, estado: r1 });
    expect(r2.status).toBe('concluida');
    expect(r2.tentativas).toBe(2);
    const novas = s.chamadas.slice(antes).filter((c) => c.url.includes('/condicoes') && c.init.method === 'POST');
    expect(novas).toHaveLength(1);
    expect(JSON.parse(novas[0].init.body).idserie).toBe(2);
  });

  it('ID não encontrado: marca id_pendente e não envia série nenhuma', async () => {
    const s = servidor((c) => (c.url.includes('?') ? resposta(204) : resposta(200, { codigo: 200 })));
    const r = await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {} });
    expect(r.status).toBe('id_pendente');
    expect(r.criada).toBe(true);
    expect(s.chamadas.some((c) => c.url.includes('/condicoes'))).toBe(false);
    // Nova tentativa não recria: só volta a procurar.
    const antes = s.chamadas.filter((c) => c.init.method === 'POST').length;
    await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {}, estado: r });
    expect(s.chamadas.filter((c) => c.init.method === 'POST').length).toBe(antes);
  });

  it('sem idserie configurado: não chama o CV', async () => {
    const f = vi.fn();
    const r = await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: { Ato: 1 }, vencimentoPadrao: '2027-01-10', f: f as any, esperar: async () => {} });
    expect(r.status).toBe('erro');
    expect(r.erro).toContain('Parcela Mensal');
    expect(f).not.toHaveBeenCalled();
  });

  it('erro na criação: status erro, nada de série', async () => {
    const s = servidor((c) => (c.url.includes('?') ? resposta(204) : resposta(422, { mensagem: 'unidade indisponível' })));
    const r = await criarReservaCompleta({ cred, corpo, series, idseriePorTipo: ids, vencimentoPadrao: '2027-01-10', f: s.f, esperar: async () => {} });
    expect(r.status).toBe('erro');
    expect(r.criada).toBe(false);
    expect(r.erro).toContain('unidade indisponível');
  });
});
