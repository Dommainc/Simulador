import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  tratarRequisicao,
  type ArmazenamentoLocal,
  type ClienteDocusign,
  type RegistroLocal,
} from '../../dev/docusignLocal';

const lojaEmMemoria = (inicial: Record<string, RegistroLocal> = {}): ArmazenamentoLocal & { dados: Record<string, RegistroLocal> } => {
  const loja = {
    dados: inicial,
    ler: () => loja.dados,
    gravar: (t: Record<string, RegistroLocal>) => { loja.dados = t; },
  };
  return loja;
};

const clienteFalso = (extra: Partial<Record<keyof ClienteDocusign, unknown>> = {}) =>
  ({
    obterToken: vi.fn(),
    criarEnvelope: vi.fn().mockResolvedValue({ envelopeId: 'env-1', status: 'enviado' }),
    consultarEnvelope: vi.fn(),
    baixarAssinado: vi.fn().mockResolvedValue(new Uint8Array([37, 80, 68, 70])),
    anularEnvelope: vi.fn().mockResolvedValue(undefined),
    ...extra,
  }) as unknown as ClienteDocusign & Record<string, ReturnType<typeof vi.fn>>;

const envio = {
  simulacaoId: 'sim-1',
  pdfBase64: 'UERG',
  nomeArquivo: 'intencao.pdf',
  assunto: 'Intenção',
  corpo: 'Assine',
  signatarios: [
    { nome: 'Maria', email: 'm@x.com' },
    { nome: 'João', email: 'j@x.com' },
  ],
  marcadoresAssinatura: ['/assina_1/', '/assina_2/'],
  marcadoresTermo: [],
};

const req = (metodo: string, rota: string, corpo: Record<string, unknown> = {}, query = '') => ({
  metodo,
  rota,
  query: new URLSearchParams(query),
  corpo,
});

describe('API local de assinatura', () => {
  it('envia, grava o registro e deixa só o primeiro com o e-mail', async () => {
    const loja = lojaEmMemoria();
    const cliente = clienteFalso();
    const r = await tratarRequisicao(req('POST', '/enviar', envio), cliente, loja, () => '2026-11-25T10:00:00Z');

    expect(r.status).toBe(200);
    expect(cliente.criarEnvelope).toHaveBeenCalledWith(expect.objectContaining({ pdfBase64: 'UERG', marcadoresAssinatura: ['/assina_1/', '/assina_2/'] }));
    expect(loja.dados['sim-1']).toEqual({
      envelopeId: 'env-1',
      status: 'enviado',
      enviadoEm: '2026-11-25T10:00:00Z',
      signatarios: [
        { ordem: 1, nome: 'Maria', email: 'm@x.com', status: 'enviado', assinadoEm: null },
        { ordem: 2, nome: 'João', email: 'j@x.com', status: 'aguardando', assinadoEm: null },
      ],
    });
  });

  it('recusa enviar de novo enquanto há envio em andamento ou concluído', async () => {
    const loja = lojaEmMemoria({ 'sim-1': { envelopeId: 'e', status: 'em_assinatura', signatarios: [], enviadoEm: 'x' } });
    const cliente = clienteFalso();
    const r = await tratarRequisicao(req('POST', '/enviar', envio), cliente, loja);
    expect(r.status).toBe(409);
    expect(cliente.criarEnvelope).not.toHaveBeenCalled();
  });

  it('permite enviar de novo depois de recusado ou anulado', async () => {
    const loja = lojaEmMemoria({ 'sim-1': { envelopeId: 'antigo', status: 'recusado', signatarios: [], enviadoEm: 'x' } });
    const r = await tratarRequisicao(req('POST', '/enviar', envio), clienteFalso(), loja);
    expect(r.status).toBe(200);
    expect(loja.dados['sim-1'].envelopeId).toBe('env-1');
  });

  it('valida o corpo do envio', async () => {
    const cliente = clienteFalso();
    expect((await tratarRequisicao(req('POST', '/enviar', {}), cliente, lojaEmMemoria())).status).toBe(400);
    expect((await tratarRequisicao(req('POST', '/enviar', { simulacaoId: 's' }), cliente, lojaEmMemoria())).status).toBe(400);
  });

  it('atualiza o status consultando o DocuSign e mantém a data de envio', async () => {
    const loja = lojaEmMemoria({ 'sim-1': { envelopeId: 'env-1', status: 'enviado', signatarios: [], enviadoEm: '2026-11-25T10:00:00Z' } });
    const cliente = clienteFalso({
      consultarEnvelope: vi.fn().mockResolvedValue({
        envelopeId: 'env-1',
        status: 'em_assinatura',
        signatarios: [{ ordem: 1, nome: 'Maria', email: 'm@x.com', status: 'assinado', assinadoEm: '2026-11-25T11:00:00Z' }],
      }),
    });
    const r = await tratarRequisicao(req('POST', '/atualizar', { simulacaoId: 'sim-1' }), cliente, loja);
    expect(r.status).toBe(200);
    expect(loja.dados['sim-1']).toMatchObject({ status: 'em_assinatura', enviadoEm: '2026-11-25T10:00:00Z' });
    expect(loja.dados['sim-1'].signatarios[0].status).toBe('assinado');
  });

  it('anula o envelope e marca como anulado', async () => {
    const loja = lojaEmMemoria({ 'sim-1': { envelopeId: 'env-1', status: 'enviado', signatarios: [], enviadoEm: 'x' } });
    const cliente = clienteFalso();
    const r = await tratarRequisicao(req('POST', '/anular', { simulacaoId: 'sim-1' }), cliente, loja);
    expect(r.status).toBe(200);
    expect(cliente.anularEnvelope).toHaveBeenCalledWith('env-1', expect.any(String));
    expect(loja.dados['sim-1'].status).toBe('anulado');
  });

  it('atualizar ou anular sem envio devolve 404', async () => {
    const cliente = clienteFalso();
    expect((await tratarRequisicao(req('POST', '/atualizar', { simulacaoId: 'x' }), cliente, lojaEmMemoria())).status).toBe(404);
    expect((await tratarRequisicao(req('POST', '/anular', { simulacaoId: 'x' }), cliente, lojaEmMemoria())).status).toBe(404);
  });

  it('só baixa o PDF quando todos assinaram', async () => {
    const naoAssinado = lojaEmMemoria({ 'sim-1': { envelopeId: 'env-1', status: 'em_assinatura', signatarios: [], enviadoEm: 'x' } });
    expect((await tratarRequisicao(req('GET', '/baixar', {}, 'simulacaoId=sim-1'), clienteFalso(), naoAssinado)).status).toBe(409);

    const assinado = lojaEmMemoria({ 'sim-1': { envelopeId: 'env-1', status: 'assinado', signatarios: [], enviadoEm: 'x' } });
    const r = await tratarRequisicao(req('GET', '/baixar', {}, 'simulacaoId=sim-1'), clienteFalso(), assinado);
    expect(r.status).toBe(200);
    expect('pdf' in r && Array.from(r.pdf)).toEqual([37, 80, 68, 70]);
  });

  it('a lista devolve tudo o que está guardado', async () => {
    const registro: RegistroLocal = { envelopeId: 'e', status: 'assinado', signatarios: [], enviadoEm: 'x' };
    const r = await tratarRequisicao(req('GET', '/lista'), clienteFalso(), lojaEmMemoria({ 'sim-1': registro }));
    expect(r).toEqual({ status: 200, json: { 'sim-1': registro } });
  });

  it('rota desconhecida devolve 404', async () => {
    expect((await tratarRequisicao(req('GET', '/nada'), clienteFalso(), lojaEmMemoria())).status).toBe(404);
  });
});

describe('o plugin só existe em desenvolvimento e só atende o próprio computador', () => {
  const fonte = readFileSync(join(process.cwd(), 'dev/docusignLocal.ts'), 'utf-8');
  const config = readFileSync(join(process.cwd(), 'vite.config.ts'), 'utf-8');

  it("usa apply: 'serve' e recusa quem não é loopback", () => {
    expect(fonte).toContain("apply: 'serve'");
    expect(fonte).toMatch(/LOOPBACK\.has\(req\.socket\.remoteAddress/);
    expect(fonte).toMatch(/403/);
  });

  it('está registrado no vite.config.ts', () => {
    expect(config).toContain('docusignLocal()');
  });

  it('o arquivo de status local é ignorado pelo git', () => {
    expect(readFileSync(join(process.cwd(), '.gitignore'), 'utf-8')).toMatch(/\.docusign-local/);
  });
});
