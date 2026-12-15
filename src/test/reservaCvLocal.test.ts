import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { acharUnidadeNoMapa, idpessoaDoPrecadastro, normalizarParametros } from '../../dev/cvReservaLocal';

describe('identificador da pessoa no pré-cadastro do CV', () => {
  it('acha o campo na raiz ou em cliente e informa qual foi', () => {
    expect(idpessoaDoPrecadastro({ idpessoa: 256 })).toEqual({ id: '256', campo: 'idpessoa' });
    expect(idpessoaDoPrecadastro({ cliente: { idpessoa_cv: '9' } })).toEqual({ id: '9', campo: 'cliente.idpessoa_cv' });
  });
  it('sem campo próprio, usa cliente.id do pré-cadastro', () => {
    expect(idpessoaDoPrecadastro({ cliente: { id: 518, nome: 'x' } })).toEqual({ id: '518', campo: 'cliente.id' });
  });
  it('sem nenhum campo conhecido devolve nulo (e o diagnóstico lista as chaves)', () => {
    expect(idpessoaDoPrecadastro({ cliente: { nome: 'x' } })).toEqual({ id: null, campo: null });
  });
});

describe('unidade no mapa do CV pelo número', () => {
  const mapa = [
    { idunidade: 1, bloco: 'BLOCO 01', unidade: 'BL 01 -1204' },
    { idunidade: 2, bloco: 'BLOCO 01', unidade: 'BL 01 -1205' },
    { idunidade: 3, bloco: 'BLOCO 02', unidade: 'BL 01 -1205' },
  ];
  it('acha pelo número mesmo com espaços e caixa diferentes', () => {
    expect(acharUnidadeNoMapa(mapa, 'Bloco 1', 'bl 01 -1204')?.idunidade).toBe(1);
  });
  it('número repetido: desempata pelo bloco ("Bloco 1" = "BLOCO 01"); sem desempate, não escolhe', () => {
    expect(acharUnidadeNoMapa(mapa, 'Bloco 2', 'BL 01 -1205')?.idunidade).toBe(3);
    expect(acharUnidadeNoMapa(mapa, 'Bloco 9', 'BL 01 -1205')).toBeNull();
  });
  it('unidade inexistente: nulo', () => {
    expect(acharUnidadeNoMapa(mapa, 'Bloco 1', 'BL 99 -1')).toBeNull();
  });
});

describe('parâmetros da integração', () => {
  it('normaliza: juros em maiúsculas com NC por padrão, descarta vazios', () => {
    expect(normalizarParametros(null)).toEqual({ formaPorTipo: {}, jurosCondicao: 'NC', empreendimentoCv: {} });
    expect(normalizarParametros({ formaPorTipo: { Ato: ' pix ', Bônus: '' }, jurosCondicao: 'nc ', empreendimentoCv: { a: 32 } })).toEqual({
      formaPorTipo: { Ato: 'pix' }, jurosCondicao: 'NC', empreendimentoCv: { a: '32' },
    });
  });
});

describe('trava da criação real (inspeção do executor local)', () => {
  const fonte = readFileSync('dev/cvReservaLocal.ts', 'utf-8');
  it('exige a chave no .env, a ausência de pendências e a confirmação da unidade, nessa ordem, antes de criar', () => {
    const iCriar = fonte.indexOf('criarReservaCompleta({');
    const iLiberada = fonte.indexOf('!prep.criacaoLiberada');
    const iOk = fonte.indexOf('!prep.resultado.ok');
    const iConfirma = fonte.indexOf('!p.confirmar');
    expect(iLiberada).toBeGreaterThan(-1);
    expect(iLiberada).toBeLessThan(iOk);
    expect(iOk).toBeLessThan(iConfirma);
    expect(iConfirma).toBeLessThan(iCriar);
  });
  it('a simulação nunca devolve as credenciais', () => {
    expect(fonte).toMatch(/const \{ cred: _segredo, \.\.\.visivel \}/);
  });
});
