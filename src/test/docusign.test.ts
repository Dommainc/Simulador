import { describe, it, expect, vi } from 'vitest';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import {
  configDoAmbiente,
  criarClienteDocusign,
  traduzirStatusEnvelope,
  traduzirStatusSignatario,
} from '../../supabase/functions/_shared/docusign';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const ambiente = {
  DOCUSIGN_AUTH_SERVER: 'account-d.docusign.com',
  DOCUSIGN_BASE_URI: 'https://demo.docusign.net',
  DOCUSIGN_ACCOUNT_ID: 'acc-1',
  DOCUSIGN_USER_ID: 'user-1',
  DOCUSIGN_INTEGRATION_KEY: 'ik-1',
  // Como fica no .env: uma linha só, com \n literal no lugar das quebras.
  DOCUSIGN_PRIVATE_KEY: privateKey.trim().replace(/\n/g, '\\n'),
};

const resposta = (corpo: unknown, status = 200) =>
  new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const decodificar = (parte: string) =>
  JSON.parse(Buffer.from(parte.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8'));

describe('configuração', () => {
  it('lê o ambiente e restaura as quebras da chave privada', () => {
    const cfg = configDoAmbiente(ambiente);
    expect(cfg.accountId).toBe('acc-1');
    expect(cfg.privateKey).toContain('-----BEGIN RSA PRIVATE KEY-----\n');
    expect(cfg.privateKey).not.toContain('\\n');
  });

  it('diz qual variável falta, sem mostrar valores', () => {
    const { DOCUSIGN_PRIVATE_KEY: _removida, ...semChave } = ambiente;
    expect(() => configDoAmbiente(semChave)).toThrow(/DOCUSIGN_PRIVATE_KEY/);
  });
});

describe('token por JWT', () => {
  it('assina o JWT com a chave RSA e troca pelo token', async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(resposta({ access_token: 'tok-1', expires_in: 3600 }));
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);
    await cliente.obterToken();

    const [url, init] = fetchSimulado.mock.calls[0];
    expect(url).toBe('https://account-d.docusign.com/oauth/token');
    const corpo = new URLSearchParams(init.body as string);
    expect(corpo.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');

    const [cab, carga, assinatura] = (corpo.get('assertion') as string).split('.');
    expect(decodificar(cab)).toEqual({ alg: 'RS256', typ: 'JWT' });
    const claims = decodificar(carga);
    expect(claims).toMatchObject({ iss: 'ik-1', sub: 'user-1', aud: 'account-d.docusign.com', scope: 'signature impersonation' });
    expect(claims.exp - claims.iat).toBe(3600);

    const verificador = createVerify('RSA-SHA256').update(`${cab}.${carga}`);
    const sigBase64 = assinatura.replace(/-/g, '+').replace(/_/g, '/');
    expect(verificador.verify(publicKey, sigBase64, 'base64')).toBe(true);
  });

  it('reaproveita o token enquanto vale', async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(resposta({ access_token: 'tok-1', expires_in: 3600 }));
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);
    await cliente.obterToken();
    await cliente.obterToken();
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it('consent_required explica como dar o consentimento', async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(resposta({ error: 'consent_required' }, 400));
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);
    await expect(cliente.obterToken()).rejects.toThrow(/consentimento/i);
  });
});

describe('criar envelope', () => {
  const signatarios = [
    { nome: 'Maria Souza', email: 'maria@exemplo.com' },
    { nome: 'João Souza', email: 'joao@exemplo.com' },
  ];

  const montar = async (extra: Record<string, unknown> = {}) => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValueOnce(resposta({ access_token: 'tok-1', expires_in: 3600 }))
      .mockResolvedValueOnce(resposta({ envelopeId: 'env-1', status: 'sent' }, 201));
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);
    const resultado = await cliente.criarEnvelope({
      pdfBase64: 'UERG',
      nomeArquivo: 'intencao.pdf',
      assunto: 'Intenção de compra',
      corpo: 'Assine o documento.',
      signatarios,
      marcadoresAssinatura: ['/assina_1/', '/assina_2/'],
      marcadoresTermo: [],
      ...extra,
    });
    const [url, init] = fetchSimulado.mock.calls[1];
    return { resultado, url: url as string, init, corpo: JSON.parse(init.body as string) };
  };

  it('usa a marca da DOMMA (logo) quando DOCUSIGN_BRAND_ID está configurado', async () => {
    const { corpo } = await montar();
    expect(corpo.brandId).toBeUndefined();

    const comMarca = await (async () => {
      const fetchSimulado = vi
        .fn()
        .mockResolvedValueOnce(resposta({ access_token: 'tok-2', expires_in: 3600 }))
        .mockResolvedValueOnce(resposta({ envelopeId: 'env-2', status: 'sent' }, 201));
      const cliente = criarClienteDocusign(configDoAmbiente({ ...ambiente, DOCUSIGN_BRAND_ID: ' brand-domma ' }), fetchSimulado);
      await cliente.criarEnvelope({
        pdfBase64: 'UERG', nomeArquivo: 'i.pdf', assunto: 'a', corpo: 'c', signatarios,
        marcadoresAssinatura: ['/assina_1/', '/assina_2/'], marcadoresTermo: [],
      });
      return JSON.parse(fetchSimulado.mock.calls[1][1].body as string);
    })();
    expect(comMarca.brandId).toBe('brand-domma');
  });

  it('só pede o aviso de conclusão quando há para onde avisar', async () => {
    expect((await montar()).corpo.eventNotification).toBeUndefined();
    const { corpo } = await montar({ avisoUrl: 'https://p.supabase.co/functions/v1/docusign-aviso' });
    expect(corpo.eventNotification).toMatchObject({
      url: 'https://p.supabase.co/functions/v1/docusign-aviso',
      events: ['envelope-completed'],
      requireAcknowledgment: 'true',
      eventData: { version: 'restv2.1', format: 'json' },
    });
  });

  it('envia ao endpoint da conta, com o token', async () => {
    const { resultado, url, init } = await montar();
    expect(resultado).toEqual({ envelopeId: 'env-1', status: 'enviado' });
    expect(url).toBe('https://demo.docusign.net/restapi/v2.1/accounts/acc-1/envelopes');
    expect(init.headers.Authorization).toBe('Bearer tok-1');
  });

  it('o documento vai em base64 e o envelope sai enviado', async () => {
    const { corpo } = await montar();
    expect(corpo.status).toBe('sent');
    expect(corpo.emailSubject).toBe('Intenção de compra');
    expect(corpo.documents).toEqual([
      { documentBase64: 'UERG', name: 'intencao.pdf', fileExtension: 'pdf', documentId: '1' },
    ]);
  });

  it('cada signatário tem a ordem sequencial e o campo ancorado no marcador dele', async () => {
    const { corpo } = await montar();
    const [maria, joao] = corpo.recipients.signers;
    expect(maria).toMatchObject({ name: 'Maria Souza', email: 'maria@exemplo.com', recipientId: '1', routingOrder: '1' });
    expect(joao).toMatchObject({ name: 'João Souza', email: 'joao@exemplo.com', recipientId: '2', routingOrder: '2' });
    expect(maria.tabs.signHereTabs).toHaveLength(1);
    expect(maria.tabs.signHereTabs[0]).toMatchObject({ anchorString: '/assina_1/', anchorIgnoreIfNotPresent: 'false', documentId: '1' });
    expect(joao.tabs.signHereTabs[0].anchorString).toBe('/assina_2/');
  });

  it('na Venda Futura cada cliente também assina o termo', async () => {
    const { corpo } = await montar({ marcadoresTermo: ['/termo_1/', '/termo_2/'] });
    const [maria, joao] = corpo.recipients.signers;
    expect(maria.tabs.signHereTabs.map((t: { anchorString: string }) => t.anchorString)).toEqual(['/assina_1/', '/termo_1/']);
    expect(joao.tabs.signHereTabs.map((t: { anchorString: string }) => t.anchorString)).toEqual(['/assina_2/', '/termo_2/']);
  });

  it('define a validade do envelope', async () => {
    const { corpo } = await montar({ expiraEmDias: 15 });
    expect(corpo.notification.expirations).toMatchObject({ expireEnabled: 'true', expireAfter: '15' });
  });

  it('recusa envelope sem signatário ou com marcadores a menos', async () => {
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), vi.fn());
    await expect(
      cliente.criarEnvelope({ pdfBase64: 'x', nomeArquivo: 'a.pdf', assunto: 's', corpo: 'c', signatarios: [], marcadoresAssinatura: [], marcadoresTermo: [] }),
    ).rejects.toThrow(/signatário/i);
    await expect(
      cliente.criarEnvelope({ pdfBase64: 'x', nomeArquivo: 'a.pdf', assunto: 's', corpo: 'c', signatarios, marcadoresAssinatura: ['/assina_1/'], marcadoresTermo: [] }),
    ).rejects.toThrow(/marcador/i);
  });

  it('traduz o erro do DocuSign', async () => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValueOnce(resposta({ access_token: 'tok-1', expires_in: 3600 }))
      .mockResolvedValueOnce(resposta({ errorCode: 'INVALID_EMAIL_ADDRESS_FOR_RECIPIENT', message: 'O e-mail é inválido' }, 400));
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);
    await expect(
      cliente.criarEnvelope({ pdfBase64: 'x', nomeArquivo: 'a.pdf', assunto: 's', corpo: 'c', signatarios, marcadoresAssinatura: ['/assina_1/', '/assina_2/'], marcadoresTermo: [] }),
    ).rejects.toThrow(/DocuSign.*INVALID_EMAIL_ADDRESS_FOR_RECIPIENT/);
  });
});

describe('status', () => {
  it('traduz os status do envelope e do signatário', () => {
    expect(traduzirStatusEnvelope('sent')).toBe('enviado');
    expect(traduzirStatusEnvelope('delivered')).toBe('em_assinatura');
    expect(traduzirStatusEnvelope('completed')).toBe('assinado');
    expect(traduzirStatusEnvelope('declined')).toBe('recusado');
    expect(traduzirStatusEnvelope('voided')).toBe('anulado');
    expect(traduzirStatusEnvelope('qualquer-outro')).toBe('falhou');
    expect(traduzirStatusSignatario('created')).toBe('aguardando');
    expect(traduzirStatusSignatario('sent')).toBe('enviado');
    expect(traduzirStatusSignatario('completed')).toBe('assinado');
  });

  it('consulta o envelope com os signatários', async () => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValueOnce(resposta({ access_token: 'tok-1', expires_in: 3600 }))
      .mockResolvedValueOnce(
        resposta({
          envelopeId: 'env-1',
          status: 'delivered',
          recipients: {
            signers: [
              { recipientId: '1', name: 'Maria', email: 'm@x.com', routingOrder: '1', status: 'completed', signedDateTime: '2026-11-25T10:00:00Z' },
              { recipientId: '2', name: 'João', email: 'j@x.com', routingOrder: '2', status: 'sent' },
            ],
          },
        }),
      );
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);
    const r = await cliente.consultarEnvelope('env-1');
    expect(fetchSimulado.mock.calls[1][0]).toBe(
      'https://demo.docusign.net/restapi/v2.1/accounts/acc-1/envelopes/env-1?include=recipients',
    );
    expect(r.status).toBe('em_assinatura');
    expect(r.signatarios).toEqual([
      { ordem: 1, nome: 'Maria', email: 'm@x.com', status: 'assinado', assinadoEm: '2026-11-25T10:00:00Z' },
      { ordem: 2, nome: 'João', email: 'j@x.com', status: 'enviado', assinadoEm: null },
    ]);
  });

  it('baixa o PDF assinado e anula o envelope', async () => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValueOnce(resposta({ access_token: 'tok-1', expires_in: 3600 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([37, 80, 68, 70]), { status: 200 }))
      .mockResolvedValueOnce(resposta({ envelopeId: 'env-1' }));
    const cliente = criarClienteDocusign(configDoAmbiente(ambiente), fetchSimulado);

    const bytes = await cliente.baixarAssinado('env-1');
    expect(Array.from(bytes)).toEqual([37, 80, 68, 70]);
    expect(fetchSimulado.mock.calls[1][0]).toBe(
      'https://demo.docusign.net/restapi/v2.1/accounts/acc-1/envelopes/env-1/documents/combined',
    );

    await cliente.anularEnvelope('env-1', 'Reenvio');
    const [url, init] = fetchSimulado.mock.calls[2];
    expect(url).toBe('https://demo.docusign.net/restapi/v2.1/accounts/acc-1/envelopes/env-1');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ status: 'voided', voidedReason: 'Reenvio' });
  });
});
