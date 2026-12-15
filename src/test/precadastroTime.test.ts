import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Bug: o gerente do Time Viabilizador não via os pré-cadastros de um corretor
 * novo do próprio time. A autorização descobria o time do dono olhando a conta
 * dele no simulador — e corretor de time sem acesso ao simulador (Viabilizador)
 * não ganha conta, então o gerente caía em "dono sem time conhecido".
 *
 * Agora, sem conta, o time do dono vem direto do CVCRM. A regra de acesso é a
 * mesma (gerente só vê corretor do mesmo time); só muda a fonte do time.
 */

const fn = readFileSync(join(process.cwd(), 'supabase/functions/cv-crm-lookup/index.ts'), 'utf-8');

function bloco(inicio: string, fim: string): string {
  const i = fn.indexOf(inicio);
  const f = fn.indexOf(fim, i);
  expect(i, `marcador não encontrado: ${inicio}`).toBeGreaterThan(-1);
  expect(f, `marcador não encontrado: ${fim}`).toBeGreaterThan(i);
  return fn.slice(i, f);
}

describe('cv-crm-lookup — time do dono do pré-cadastro sem conta no simulador', () => {
  const gerente = bloco('const timeDoDono = donoPerfil', 'async function timeDoCorretorNoCvcrm');

  it('só consulta o CVCRM quando o dono NÃO tem conta; conta sem time continua negada', () => {
    expect(gerente).toContain('donoPerfil');
    expect(gerente).toMatch(/donoPerfil\s*\?\s*\(donoPerfil\.cvcrm_idtime \?\? null\)\s*:\s*await timeDoCorretorNoCvcrm\(corretorPreCadastro\)/);
  });

  it('a comparação de time continua exata: mesmo time do gerente', () => {
    expect(gerente).toContain('timeDoDono === timeDoGerente');
    expect(gerente).toContain('if (!timeDoDono)');
  });

  it('falha ou ausência no CVCRM nega o acesso, nunca libera', () => {
    const helper = bloco('async function timeDoCorretorNoCvcrm', 'async function registrarCcaSeNova');
    expect(helper).toContain('if (!res.ok) return null;');
    expect(helper).toMatch(/catch \(e\)[\s\S]*return null;/);
    expect(helper).not.toContain('return true');
  });

  it('percorre as páginas da rota de corretores até achar o id', () => {
    const helper = bloco('async function timeDoCorretorNoCvcrm', 'async function registrarCcaSeNova');
    expect(helper).toContain('/api/v1/cadastros/corretores?limit=');
    expect(helper).toContain('offset=${pagina * LIMITE}');
    expect(helper).toContain('lote.length < LIMITE');
  });

  it('só gerente passa por aqui: quem vê só as próprias ou todas não muda', () => {
    const decisao = bloco('if (papel === "proprias")', 'const timeDoGerente');
    expect(decisao).toContain('corretorUsuario === corretorPreCadastro');
    expect(fn.indexOf('papel === "todas"')).toBeLessThan(fn.indexOf('timeDoCorretorNoCvcrm(corretorPreCadastro)'));
  });
});

describe('cv-crm-lookup — gerente do time do corretor vindo do pré-cadastro', () => {
  const helper = bloco('async function gerenteDoTimeDoCorretor', 'async function registrarCcaSeNova');

  it('usa o time da conta e, sem conta ou sem time, o time do CVCRM', () => {
    expect(helper).toMatch(/perfil\?\.cvcrm_idtime != null[\s\S]*:\s*await timeDoCorretorNoCvcrm\(idcorretor\)/);
  });

  it('só conta como gerente quem tem ver_do_time e não vê nem gerencia todas', () => {
    expect(helper).toContain('"simulacoes.ver_do_time"');
    expect(helper).toContain('"simulacoes.ver_todas"');
    expect(helper).toContain('"simulacoes.gerenciar_todas"');
  });

  it('nunca derruba a consulta: falha devolve vazio', () => {
    expect(helper).toMatch(/catch \(e\)[\s\S]*return "";/);
  });

  it('devolve o gerente no intermediário da resposta', () => {
    expect(fn).toContain('manager_name:     gerenteDoTime');
    expect(fn).toContain('await gerenteDoTimeDoCorretor(decisao.corretorPreCadastro, corretorUserId)');
  });
});

describe('cv-crm-lookup — RG vindo do pré-cadastro', () => {
  it('devolve o RG do cliente e dos associados', () => {
    expect(fn).toContain('rg:           extrairRg(c)');
    expect(fn).toContain('rg:              extrairRg(a)');
  });
  it('aceita o RG como texto ou como objeto com número', () => {
    const f = bloco('function extrairRg', 'interface DecisaoAcesso');
    expect(f).toContain('p.rg ?? p.RG');
    expect(f).toContain('bruto.numero');
  });
});
