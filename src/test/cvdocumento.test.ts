// @vitest-environment node
// Código de função do Supabase: roda fora do navegador.
import { describe, expect, it, vi } from 'vitest';
import {
  anexarAssinadoNoCv,
  configCvDoAmbiente,
  enviarDocumentoAoPrecadastro,
  type ConfigCvDocumento,
  type RepositorioEnvioCv,
  type SituacaoCv,
} from '../../supabase/functions/_shared/cvdocumento';

const ambiente = { CVCRM_DOMAIN: 'https://x.cvcrm.com.br/', CVCRM_EMAIL: 'a@b.com', CVCRM_TOKEN: 't' };
const config: ConfigCvDocumento = { dominio: 'https://x.cvcrm.com.br', email: 'a@b.com', token: 't', idtipo: 17 };
const pdf = new TextEncoder().encode('%PDF-1.7');
const resposta = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const nada: SituacaoCv = { precadastroId: null, enviadoEm: null, erro: null };

function repositorio(parcial: Partial<RepositorioEnvioCv> = {}) {
  return {
    reservar: vi.fn(async () => true),
    precadastroId: vi.fn(async () => '321' as string | null),
    baixarPdf: vi.fn(async () => pdf),
    concluir: vi.fn(async () => {}),
    falhar: vi.fn(async () => {}),
    ...parcial,
  };
}

describe('configuração do anexo no CV', () => {
  it('usa o tipo 17 (Intenção de compra) quando nada é informado', () => {
    expect(configCvDoAmbiente(ambiente)).toEqual(config);
  });

  it('aceita outro código e desliga com 0 ou sem acesso ao CV', () => {
    expect(configCvDoAmbiente({ ...ambiente, CVCRM_IDTIPO_PROPOSTA_ASSINADA: '42' })?.idtipo).toBe(42);
    expect(configCvDoAmbiente({ ...ambiente, CVCRM_IDTIPO_PROPOSTA_ASSINADA: '0' })).toBeNull();
    expect(configCvDoAmbiente({ ...ambiente, CVCRM_TOKEN: '' })).toBeNull();
  });
});

describe('envio do documento ao pré-cadastro', () => {
  it('manda o PDF em base64 com o pré-cadastro e o tipo', async () => {
    const f = vi.fn(async () => resposta({ sucesso: true }));
    await enviarDocumentoAoPrecadastro(config, { idprecadastro: 321, pdf }, f);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x.cvcrm.com.br/api/v1/comercial/precadastro/documentos');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ email: 'a@b.com', token: 't' });
    expect(JSON.parse(String(init.body))).toEqual({ idprecadastro: 321, idtipo: 17, documento_base64: btoa('%PDF-1.7') });
  });

  it('falha quando o CV recusa ou responde sem sucesso', async () => {
    await expect(
      enviarDocumentoAoPrecadastro(config, { idprecadastro: 1, pdf }, async () => resposta({ error: 'não existe' }, 400)),
    ).rejects.toThrow('HTTP 400): não existe');
    await expect(
      enviarDocumentoAoPrecadastro(config, { idprecadastro: 1, pdf }, async () => new Response('<h1>503</h1>', { status: 503 })),
    ).rejects.toThrow('HTTP 503');
  });

  it('aceita o HTTP 200 sem `sucesso: true`, para não enviar o mesmo arquivo de novo', async () => {
    for (const corpo of ['', 'ok', '{"mensagem":"Documento cadastrado"}', '{"sucesso":"true"}']) {
      await expect(
        enviarDocumentoAoPrecadastro(config, { idprecadastro: 1, pdf }, async () => new Response(corpo)),
      ).resolves.toBeUndefined();
    }
  });

  it('recusa o 200 que diz que falhou ou que é uma página', async () => {
    await expect(
      enviarDocumentoAoPrecadastro(config, { idprecadastro: 1, pdf }, async () => resposta({ sucesso: false, mensagem: 'tipo inválido' })),
    ).rejects.toThrow('HTTP 200): {"sucesso":false,"mensagem":"tipo inválido"}');
    await expect(
      enviarDocumentoAoPrecadastro(config, { idprecadastro: 1, pdf }, async () => new Response('<!DOCTYPE html><h1>Manutenção</h1>')),
    ).rejects.toThrow('Manutenção');
  });
});

describe('anexar a intenção assinada', () => {
  const ok = async () => resposta({ sucesso: true });

  it('envia e grava o pré-cadastro usado', async () => {
    const repo = repositorio();
    const r = await anexarAssinadoNoCv(nada, config, repo, ok);
    expect(r).toMatchObject({ precadastroId: '321', erro: null });
    expect(r.enviadoEm).toBeTruthy();
    expect(repo.concluir).toHaveBeenCalledWith('321', r.enviadoEm);
  });

  it('não envia de novo o que já foi anexado nem o que outro pedido está enviando', async () => {
    const f = vi.fn(ok);
    const enviado = { precadastroId: '321', enviadoEm: '2026-12-16T10:00:00Z', erro: null };
    expect(await anexarAssinadoNoCv(enviado, config, repositorio(), f)).toBe(enviado);
    await anexarAssinadoNoCv(nada, config, repositorio({ reservar: vi.fn(async () => false) }), f);
    expect(f).not.toHaveBeenCalled();
  });

  it('registra o motivo quando não há pré-cadastro', async () => {
    const f = vi.fn(ok);
    const repo = repositorio({ precadastroId: vi.fn(async () => null) });
    const r = await anexarAssinadoNoCv(nada, config, repo, f);
    expect(r.erro).toContain('pré-cadastro');
    expect(repo.falhar).toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
  });

  it('com o CV fora do ar, devolve o erro sem marcar como enviado', async () => {
    const repo = repositorio();
    const r = await anexarAssinadoNoCv(nada, config, repo, async () => new Response('', { status: 503 }));
    expect(r.enviadoEm).toBeNull();
    expect(r.erro).toContain('HTTP 503');
    expect(repo.falhar).toHaveBeenCalledWith(r.erro);
    expect(repo.concluir).not.toHaveBeenCalled();
  });
});
