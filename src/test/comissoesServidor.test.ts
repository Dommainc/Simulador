import { afterAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Armazem, type Acesso } from '../../dev/comissoes/armazem';
import { atenderSienge, billIdDoTitulo, situacaoDoPagamento, type AmbienteSienge } from '../../supabase/functions/_shared/comissoes/siengeProxy';
import { atenderCV, type AmbienteCV } from '../../supabase/functions/_shared/comissoes/cvProxy';

// O jsdom não tem AbortSignal.timeout (o Node e o Deno, onde estes núcleos rodam, têm).
if (typeof (AbortSignal as { timeout?: unknown }).timeout !== 'function') {
  (AbortSignal as unknown as { timeout: (ms: number) => AbortSignal }).timeout = () => new AbortController().signal;
}

const pasta = mkdtempSync(join(tmpdir(), 'comissoes-'));
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

const acesso = (p: Partial<Acesso>): Acesso => ({ userId: 'u1', email: 'x@domma.com', lancar: false, enviar: false, configurar: false, ...p });
const backoffice = acesso({ lancar: true, enviar: true });
const admin = acesso({ lancar: true, enviar: true, configurar: true });

describe('armazém local (no lugar do banco e do RLS)', () => {
  const arm = new Armazem(pasta);

  it('semeia as regras por cargo e lê com os papéis aninhados', () => {
    const { data } = arm.consultar({ tabela: 'comissoes_regras', acao: 'select', colunas: '*, regra_papeis:comissoes_regra_papeis(*)', ordem: [{ coluna: 'nome', asc: true }] }, backoffice);
    const regras = data as { nome: string; regra_papeis: unknown[] }[];
    expect(regras).toHaveLength(6);
    expect(regras.find((r) => r.nome === 'IMOB · padrão')?.regra_papeis).toHaveLength(3);
  });

  it('quem não tem permissão do módulo não lê nada', () => {
    expect(() => arm.consultar({ tabela: 'comissoes_regras', acao: 'select' }, acesso({}))).toThrow(/não liberado/);
  });

  it('Backoffice não altera regras nem dados bancários; quem configura altera', () => {
    expect(() => arm.rpc('comissoes_salvar_regra', { p_regra: {}, p_papeis: [] }, backoffice)).toThrow(/configura/);
    expect(() => arm.consultar({ tabela: 'comissoes_beneficiarios', acao: 'update', valores: { pix: 'x' }, filtros: [] }, backoffice)).toThrow(/configura/);
    arm.consultar({ tabela: 'comissoes_beneficiarios', acao: 'update', valores: { pix: 'nova@pix' }, filtros: [{ op: 'eq', coluna: 'tipo', valor: 'fixo' }] }, admin);
    const { data } = arm.consultar({ tabela: 'comissoes_beneficiarios_pix_historico', acao: 'select' }, admin);
    expect((data as unknown[]).length).toBe(3);
    expect(() => arm.consultar({ tabela: 'comissoes_beneficiarios_pix_historico', acao: 'select' }, backoffice)).toThrow(/histórico de Pix/);
  });

  it('quem envia grava o estado do envio, mas não os parâmetros nem apaga a trava do título', () => {
    arm.consultar({ tabela: 'comissoes_configuracoes', acao: 'upsert', linhas: [{ chave: 'sienge_os_OS-2026-00001', valor: '{}' }] }, backoffice);
    expect(() => arm.consultar({ tabela: 'comissoes_configuracoes', acao: 'upsert', linhas: [{ chave: 'sienge_empresa_mad', valor: '15' }] }, backoffice)).toThrow(/parâmetros/);
    expect(() => arm.consultar({ tabela: 'comissoes_configuracoes', acao: 'delete', filtros: [{ op: 'eq', coluna: 'chave', valor: 'sienge_titulo_OS2026-00001-501' }] }, admin)).toThrow(/não pode ser apagado/);
  });

  it('OS: numeração sequencial por ano, uma OS válida por venda e tipo, só pelas funções', () => {
    const a = arm.rpc('comissoes_emitir_os', { p_tipo: 'comissao', p_venda_chave: 'liv|1|101', p_venda_cv_id: '1230', p_regra_id: null, p_snapshot: {} }, backoffice) as { numero: string; id: string };
    expect(a.numero).toMatch(/^OS-\d{4}-00001$/);
    expect(() => arm.rpc('comissoes_emitir_os', { p_tipo: 'comissao', p_venda_chave: 'liv|1|101', p_snapshot: {} }, backoffice)).toThrow(/Já existe OS/);
    expect(() => arm.consultar({ tabela: 'comissoes_ordens_servico', acao: 'insert', linhas: [{ numero: 'X' }] }, admin)).toThrow(/só muda pelas funções/);
    expect(() => arm.rpc('comissoes_cancelar_os', { p_id: a.id, p_motivo: ' ' }, backoffice)).toThrow(/motivo/);
    arm.rpc('comissoes_cancelar_os', { p_id: a.id, p_motivo: 'valor errado' }, backoffice);
    const b = arm.rpc('comissoes_emitir_os', { p_tipo: 'comissao', p_venda_chave: 'liv|1|101', p_snapshot: {} }, backoffice) as { numero: string };
    expect(b.numero).toMatch(/-00002$/);
  });
});

const respostaJson = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(corpo === null ? '' : JSON.stringify(corpo), { status, headers });

function ambSienge(p: Partial<AmbienteSienge> = {}): AmbienteSienge {
  const enviados = new Set<string>();
  return {
    subdominio: 'domma', usuario: 'api', senha: 'segredo', escritaLigada: true,
    pode: () => true,
    fetch: vi.fn(async () => respostaJson(null, 201, { location: '/bills/777' })) as unknown as typeof fetch,
    jaEnviado: async (d) => enviados.has(d),
    registrarEnvio: async (d) => void enviados.add(d),
    ...p,
  };
}

const titulo = {
  debtorId: 15, creditorId: 501, documentIdentificationId: 'NF', documentNumber: 'OS2026-00001-501', issueDate: '2026-11-30',
  dueDate: '2026-12-10', billDate: '2026-11-18', baseDate: '2026-11-18', installmentsNumber: 1, indexId: 0, totalInvoiceAmount: 6022.55,
};

describe('Sienge — travas de escrita e leitura do pagamento', () => {
  it('cria o título uma vez e recusa o reenvio do mesmo documento', async () => {
    const amb = ambSienge();
    const r1 = await atenderSienge({ recurso: 'criarTitulo', titulo }, amb);
    expect(r1).toMatchObject({ status: 200, corpo: { status: 201, resposta: { id: 777 } } });
    const r2 = await atenderSienge({ recurso: 'criarTitulo', titulo }, amb);
    expect(r2.status).toBe(409);
    expect(amb.fetch).toHaveBeenCalledTimes(1);
  });

  it('com a escrita desligada ou sem permissão de envio, nada sai', async () => {
    const desligada = ambSienge({ escritaLigada: false });
    expect((await atenderSienge({ recurso: 'criarTitulo', titulo }, desligada)).status).toBe(403);
    const semPermissao = ambSienge({ pode: (a) => a !== 'enviar' });
    expect((await atenderSienge({ recurso: 'criarTitulo', titulo }, semPermissao)).status).toBe(403);
    expect(desligada.fetch).not.toHaveBeenCalled();
    expect(semPermissao.fetch).not.toHaveBeenCalled();
  });

  it('anexa o PDF ao título: POST /bills/{id}/attachments, multipart com o campo file', async () => {
    const amb = ambSienge();
    const base64 = Buffer.from('%PDF-1.4 teste').toString('base64');
    const r = await atenderSienge({ recurso: 'anexarTitulo', billId: 777, descricao: 'Ordem de serviço OS-2026-00003', nomeArquivo: 'OS-2026-00003.pdf', tipo: 'application/pdf', base64 }, amb);
    expect(r.status).toBe(200);
    const [url, init] = (amb.fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(String(url)).toMatch(/\/bills\/777\/attachments\?description=Ordem%20de%20servi%C3%A7o%20OS-2026-00003$/);
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get('file')).toBeTruthy();
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });

  it('anexo: recusa id inválido, falta de conteúdo e quem não pode enviar, sem chamar o Sienge', async () => {
    const base64 = Buffer.from('x').toString('base64');
    const amb = ambSienge();
    expect((await atenderSienge({ recurso: 'anexarTitulo', billId: 'abc', base64 }, amb)).status).toBe(400);
    expect((await atenderSienge({ recurso: 'anexarTitulo', billId: 777 }, amb)).status).toBe(400);
    expect((await atenderSienge({ recurso: 'anexarTitulo', billId: 777, base64 }, ambSienge({ pode: (a) => a !== 'enviar' }))).status).toBe(403);
    expect(amb.fetch).not.toHaveBeenCalled();
  });

  it('sem credenciais, avisa quais faltam', async () => {
    const r = await atenderSienge({ recurso: 'situacaoTitulo', documentNumber: 'OS2026-00001-501', issueDate: '2026-11-18' }, ambSienge({ usuario: '', senha: '' }));
    expect(r.status).toBe(503);
    expect((r.corpo as { mensagem: string }).mensagem).toMatch(/SIENGE_USUARIO.*SIENGE_SENHA/);
  });

  it('pago só quando TODAS as parcelas estão "Totalmente paga" (não usa o status do título)', () => {
    expect(situacaoDoPagamento([{ situation: 'Totalmente paga' }, { situation: 'Totalmente paga' }])).toEqual({ pago: true, parcelas: 2, parcelasPagas: 2, dataPagamento: null });
    expect(situacaoDoPagamento([{ situation: 'Totalmente paga' }, { situation: 'Parcialmente paga' }]).pago).toBe(false);
    expect(situacaoDoPagamento([{ situation: 'Não paga' }]).pago).toBe(false);
    expect(situacaoDoPagamento([]).pago).toBe(false);
  });

  it('acha o título pelo número e pela data; número repetido ou ausente não passa', () => {
    expect(billIdDoTitulo([{ id: 77, documentNumber: 'OS2026-00001-501' }], 'OS2026-00001-501')).toEqual({ id: 77 });
    expect(billIdDoTitulo([{ id: 77, documentNumber: 'OS2026-00001-502' }], 'OS2026-00001-501').id).toBeNull();
    expect(billIdDoTitulo([{ id: 1, documentNumber: 'X' }, { id: 2, documentNumber: 'X' }], 'X').id).toBeNull();
  });

});

function ambCV(p: Partial<AmbienteCV> = {}): AmbienteCV {
  return {
    base: 'https://domma.cvcrm.com.br', token: 't', email: 'e@domma.com', senha: 's',
    reservasEscrita: [], escritaLigada: true, pode: () => true,
    requisitarComCorpo: vi.fn(),
    fetch: vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/auth/token')) return respostaJson({ token: 'abc' });
      if (init?.method === 'POST') return respostaJson({ id: 1 }, 201);
      return respostaJson({ data: [] });
    }) as unknown as typeof fetch,
    ...p,
  };
}
const comissao = { comissaoTipo: 'C', tipoValor: 'V', para: 'CR', quem: '301', valor: 648 };

describe('CV — travas da criação de comissão', () => {
  it('só na reserva de teste 1242 (ou liberada), com a escrita ligada e permissão de envio', async () => {
    expect((await atenderCV({ recurso: 'criarComissaoReservaV3', parametros: { idReserva: '1230', comissao } }, ambCV())).status).toBe(403);
    expect((await atenderCV({ recurso: 'criarComissaoReservaV3', parametros: { idReserva: '1242', comissao } }, ambCV({ escritaLigada: false }))).status).toBe(403);
    expect((await atenderCV({ recurso: 'criarComissaoReservaV3', parametros: { idReserva: '1242', comissao } }, ambCV({ pode: (a) => a !== 'enviar' }))).status).toBe(403);
  });

  it('manda o valor como decimal em string ("648.00")', async () => {
    const amb = ambCV();
    const r = await atenderCV({ recurso: 'criarComissaoReservaV3', parametros: { idReserva: '1242', comissao } }, amb);
    expect(r.corpo).toMatchObject({ status: 201 });
    const post = (amb.fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.find(([, i]) => i?.method === 'POST' && !String(i.body).includes('senha'));
    expect(JSON.parse(String(post?.[1].body)).valor).toBe('648.00');
  });

  it('token v3 que não é JWT cai no login com a senha do painel gestor', async () => {
    const amb = ambCV({ tokenV3: 'abcdef1234567890abcdef1234567890abcd' });
    const r = await atenderCV({ recurso: 'criarComissaoReservaV3', parametros: { idReserva: '1242', comissao } }, amb);
    expect(r.corpo).toMatchObject({ status: 201 });
    const chamadas = (amb.fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls;
    expect(chamadas.some(([u]) => String(u).endsWith('/api/v3/auth/token'))).toBe(true);
  });

  it('não cria se a pessoa já tem comissão na reserva', async () => {
    const amb = ambCV({
      fetch: vi.fn(async (url: string) => (String(url).endsWith('/auth/token') ? respostaJson({ token: 'abc' }) : respostaJson({ data: [{ para: 'CR', quem: '301' }] }))) as unknown as typeof fetch,
    });
    const r = await atenderCV({ recurso: 'criarComissaoReservaV3', parametros: { idReserva: '1242', comissao } }, amb);
    expect(r.corpo).toMatchObject({ status: 409 });
  });
});
