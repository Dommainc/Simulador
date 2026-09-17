import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * cv-crm-sync roda no Deno (edge function), fora do alcance do vitest. Como em
 * seguranca.test.ts e permissoes.test.ts, o teste lê o código-fonte e confere
 * a estrutura — impede que alguém reintroduza o bug sem perceber, mesmo sem
 * poder executar a função aqui.
 *
 * Bug corrigido: o sync casava corretor só por e-mail. Quando o CVCRM corrigia
 * um e-mail (o caso real: "biasalgdinho..." → "biasalgadinho...", uma letra
 * que faltava), o sync não reconhecia a mesma pessoa, tentava criar uma conta
 * nova e falhava sempre no mesmo lugar — o id do CVCRM já pertencia à conta
 * antiga. A mesma falha se repetia em toda sincronização, de hora em hora,
 * por dias.
 */

const fn = readFileSync(
  join(process.cwd(), 'supabase/functions/cv-crm-sync/index.ts'), 'utf-8'
);

function blocoEntre(inicio: string, fim: string): string {
  const i = fn.indexOf(inicio);
  const f = fn.indexOf(fim, i);
  expect(i, `marcador de início não encontrado: ${inicio}`).toBeGreaterThan(-1);
  expect(f, `marcador de fim não encontrado: ${fim}`).toBeGreaterThan(i);
  return fn.slice(i, f);
}

describe('cv-crm-sync — casa corretor pelo id do CVCRM, não só por e-mail', () => {
  const passo1 = blocoEntre('// ── Passo 1:', '// ── Passo 2:');
  const passo2 = blocoEntre('// ── Passo 2:', '// ── Quem não bateu');

  it('o passo 1 casa por idcorretor (porIdCorretor), antes de qualquer coisa por e-mail', () => {
    expect(passo1).toContain('porIdCorretor.get(idCorretorStr)');
  });

  it('quando o e-mail mudou e não há conflito, atualiza o e-mail e registra em "atualizados", não em "criados"', () => {
    expect(passo1).toContain('alteracao.email = emailNovo');
    expect(passo1).toContain('atualizados.push(');
    expect(passo1).not.toContain('criados.push(');
  });

  it('quando o e-mail mudou mas já existe outra conta com esse e-mail, vira falha explicável — nunca sobrescreve às cegas', () => {
    expect(passo1).toContain('emJaUsado');
    expect(passo1).toMatch(/falhas\.push\(\{[\s\S]{0,200}já existe outra conta com esse e-mail/);
    // A trava é justamente NÃO setar alteracao.email neste caminho.
    const ramoConflito = passo1.slice(passo1.indexOf('if (emJaUsado)'), passo1.indexOf('} else {'));
    expect(ramoConflito).not.toContain('alteracao.email');
  });

  it('o passo 2 só casa por e-mail ou cria quando o idcorretor ainda não foi tratado no passo 1', () => {
    expect(passo2).toContain('idsCorretorTratados.has(idCorretorStr)');
    expect(passo2.indexOf('idsCorretorTratados.has(idCorretorStr)'))
      .toBeLessThan(passo2.indexOf('perfilExistente'));
  });

  it('o passo 2 ainda cria conta nova quando não há id nem e-mail correspondente (corretor genuinamente novo)', () => {
    expect(passo2).toContain('admin.auth.admin.createUser');
    expect(passo2).toContain('criados.push(');
  });

  it('idsCorretorTratados fecha o ciclo: quem foi tratado não vira "sem correspondência"', () => {
    const semCorrespondencia = blocoEntre('// ── Quem não bateu', '// ── Quem saiu do CVCRM');
    expect(semCorrespondencia).toContain('idsCorretorTratados.has(String(perfil.cvcrm_corretor_id))');
  });

  // Achado em produção: uma conta de Administrador tinha um id de teste do
  // CVCRM preso nela havia meses. Como o passo 1 confiava em QUALQUER conta
  // com cvcrm_corretor_id preenchido, isso bloqueava para sempre a conta de
  // verdade daquele corretor — e, se o CVCRM mudasse o e-mail desse id, o
  // sync teria "corrigido" o e-mail de LOGIN da conta de admin para
  // acompanhar. cvcrm_corretor_id só é fonte de verdade em conta do perfil
  // Corretor.
  it('só confia em cvcrm_corretor_id de conta do perfil Corretor (permissoes_fixas)', () => {
    const montaMapa = blocoEntre('const perfilPorIdCorretor = new Map', '// idcorretor já resolvido');
    expect(montaMapa).toContain('idsCorretores.has(p.user_id)');

    // idsCorretores precisa estar calculado ANTES do mapa usá-lo, e a conta de
    // serviço (admin = clienteAdmin(), dentro de sincronizar()) precisa
    // existir antes de ser usada nessa busca — `const` usado antes de
    // declarado derruba a função inteira em runtime. `sincronizar` tem sua
    // própria instância de `admin`; a busca é sempre a mais próxima ANTES de
    // idsCorretores, não a primeira do arquivo (há outras em outras funções).
    const iSincronizar = fn.indexOf('async function sincronizar(');
    const iIdsCorretores = fn.indexOf('const idsCorretores = new Set', iSincronizar);
    const iMontaMapa = fn.indexOf('const perfilPorIdCorretor = new Map', iSincronizar);
    const iAdmin = fn.lastIndexOf('const admin = clienteAdmin();', iIdsCorretores);

    expect(iSincronizar).toBeGreaterThan(-1);
    expect(iIdsCorretores).toBeGreaterThan(iSincronizar);
    expect(iIdsCorretores).toBeLessThan(iMontaMapa);
    expect(iAdmin).toBeGreaterThan(iSincronizar);
    expect(iAdmin).toBeLessThan(iIdsCorretores);
  });
});

/**
 * Achado em produção (17/09): o filtro de elegibilidade exigia idtime
 * preenchido, e 53 corretores ativos ficavam de fora por não terem time no
 * CVCRM — parte corretor parceiro de imobiliária externa (não tem time
 * mesmo, e não precisa: o acesso ao próprio pré-cadastro depende só do
 * idcorretor), parte gente de time interno que o CVCRM não marcou. O filtro
 * agora só exige login ativo; quem fica sem idtime entra com cvcrm_idtime
 * nulo de verdade — NUNCA a string "null", que apareceria como um "time"
 * fantasma e correntes pessoas sem time entre si numa comparação de string.
 */
describe('cv-crm-sync — corretor sem time no CVCRM não fica de fora', () => {
  const filtro = blocoEntre('const corretores = todos.filter(', 'const porEmail = new Map');

  it('o filtro de elegibilidade não exige mais idtime preenchido', () => {
    expect(filtro).not.toMatch(/c\?\.idtime !== null && c\?\.idtime !== undefined &&\s*\n\s*!timesSemAcesso/);
    expect(filtro).toContain('String(c?.ativo_login ?? "").toUpperCase() === "S"');
  });

  it('idtimeOuNull grava null de verdade para quem não tem time — nunca a string "null"', () => {
    expect(fn).toContain('const idtimeOuNull = (v: unknown) => (v === null || v === undefined ? null : String(v));');
    // As três gravações de cvcrm_idtime em sincronizar() usam o helper, não String() direto.
    const corpoSincronizar = fn.slice(fn.indexOf('async function sincronizar('), fn.indexOf('serve(async (req)'));
    const gravacoes = corpoSincronizar.match(/cvcrm_idtime: [^,]+,/g) ?? [];
    expect(gravacoes.length).toBeGreaterThanOrEqual(3);
    for (const gravacao of gravacoes) {
      expect(gravacao).toContain('idtimeOuNull(');
    }
  });
});
