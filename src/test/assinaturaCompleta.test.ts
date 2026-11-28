import { describe, it, expect, vi } from 'vitest';
import {
  tratarRequisicao,
  type ArmazenamentoLocal,
  type ClienteDocusign,
  type RegistroLocal,
} from '../../dev/docusignLocal';
import { assinaturaCompleta, acabouDeCompletar, type AssinaturaSimulacao } from '@/lib/assinatura';

const assinatura = (status: AssinaturaSimulacao['status'], signatarios: ('assinado' | 'enviado' | 'aguardando')[]): AssinaturaSimulacao => ({
  envelopeId: 'env-1',
  status,
  enviadoEm: '2026-11-26T10:00:00Z',
  signatarios: signatarios.map((s, i) => ({
    ordem: i + 1,
    nome: `Cliente ${i + 1}`,
    email: `c${i + 1}@x.com`,
    status: s,
    assinadoEm: s === 'assinado' ? '2026-11-26T11:00:00Z' : null,
  })),
});

describe('assinaturaCompleta: só vale com o envelope concluído e todos os signatários assinados', () => {
  it('concluído e todos assinaram', () => {
    expect(assinaturaCompleta(assinatura('assinado', ['assinado', 'assinado']))).toBe(true);
  });

  it('envelope em curso, mesmo com parte assinada, não é completo', () => {
    expect(assinaturaCompleta(assinatura('em_assinatura', ['assinado', 'enviado']))).toBe(false);
  });

  it('envelope marcado como concluído, mas com signatário pendente, não é completo', () => {
    expect(assinaturaCompleta(assinatura('assinado', ['assinado', 'aguardando']))).toBe(false);
  });

  it('recusado, anulado e com falha não são completos', () => {
    for (const status of ['recusado', 'anulado', 'falhou'] as const) {
      expect(assinaturaCompleta(assinatura(status, ['assinado', 'assinado']))).toBe(false);
    }
  });

  it('sem signatários ou sem assinatura não é completo', () => {
    expect(assinaturaCompleta(assinatura('assinado', []))).toBe(false);
    expect(assinaturaCompleta(null)).toBe(false);
    expect(assinaturaCompleta(undefined)).toBe(false);
  });
});

describe('acabouDeCompletar: dispara uma única vez, na virada', () => {
  const parcial = assinatura('em_assinatura', ['assinado', 'enviado']);
  const completa = assinatura('assinado', ['assinado', 'assinado']);

  it('parcial para completa dispara', () => {
    expect(acabouDeCompletar(parcial, completa)).toBe(true);
  });

  it('sem estado anterior, mas já completa, dispara (primeira leitura da tela)', () => {
    expect(acabouDeCompletar(undefined, completa)).toBe(true);
  });

  it('completa para completa não dispara de novo', () => {
    expect(acabouDeCompletar(completa, completa)).toBe(false);
  });

  it('parcial para parcial não dispara', () => {
    expect(acabouDeCompletar(parcial, assinatura('em_assinatura', ['assinado', 'enviado']))).toBe(false);
  });
});

// --- API local: o PDF assinado é guardado uma vez, quando o envelope conclui -----------------

const lojaEmMemoria = (inicial: Record<string, RegistroLocal>) => {
  const guardados: { simulacaoId: string; bytes: Uint8Array }[] = [];
  const loja: ArmazenamentoLocal & { dados: Record<string, RegistroLocal>; guardados: typeof guardados } = {
    dados: inicial,
    guardados,
    ler: () => loja.dados,
    gravar: (t) => { loja.dados = t; },
    guardarPdf: (simulacaoId, bytes) => { guardados.push({ simulacaoId, bytes }); },
  };
  return loja;
};

const envelopeConcluido = {
  envelopeId: 'env-1',
  status: 'assinado',
  signatarios: [
    { ordem: 1, nome: 'Maria', email: 'm@x.com', status: 'assinado', assinadoEm: '2026-11-26T11:00:00Z' },
    { ordem: 2, nome: 'João', email: 'j@x.com', status: 'assinado', assinadoEm: '2026-11-26T11:05:00Z' },
  ],
};

const clienteFalso = (consultar: unknown, baixar: unknown = vi.fn().mockResolvedValue(new Uint8Array([37, 80, 68, 70]))) =>
  ({
    consultarEnvelope: consultar,
    baixarAssinado: baixar,
  }) as unknown as ClienteDocusign & { consultarEnvelope: ReturnType<typeof vi.fn>; baixarAssinado: ReturnType<typeof vi.fn> };

const atualizar = (cliente: ClienteDocusign, loja: ArmazenamentoLocal) =>
  tratarRequisicao({ metodo: 'POST', rota: '/atualizar', query: new URLSearchParams(), corpo: { simulacaoId: 'sim-1' } }, cliente, loja, () => '2026-11-26T12:00:00Z');

const andamento = (): Record<string, RegistroLocal> => ({
  'sim-1': { envelopeId: 'env-1', status: 'em_assinatura', signatarios: [], enviadoEm: '2026-11-26T10:00:00Z' },
});

describe('API local: PDF assinado guardado ao concluir', () => {
  it('ao virar concluído, baixa e guarda o PDF e marca quando', async () => {
    const loja = lojaEmMemoria(andamento());
    const cliente = clienteFalso(vi.fn().mockResolvedValue(envelopeConcluido));
    const r = await atualizar(cliente, loja);
    expect(r.status).toBe(200);
    expect(cliente.baixarAssinado).toHaveBeenCalledTimes(1);
    expect(loja.guardados).toHaveLength(1);
    expect(loja.guardados[0].simulacaoId).toBe('sim-1');
    expect(loja.dados['sim-1'].pdfAssinadoEm).toBe('2026-11-26T12:00:00Z');
  });

  it('atualizar de novo, já concluído, não baixa outra vez', async () => {
    const loja = lojaEmMemoria(andamento());
    const cliente = clienteFalso(vi.fn().mockResolvedValue(envelopeConcluido));
    await atualizar(cliente, loja);
    await atualizar(cliente, loja);
    expect(cliente.baixarAssinado).toHaveBeenCalledTimes(1);
    expect(loja.guardados).toHaveLength(1);
  });

  it('envelope ainda em curso não baixa nada', async () => {
    const loja = lojaEmMemoria(andamento());
    const cliente = clienteFalso(vi.fn().mockResolvedValue({ ...envelopeConcluido, status: 'em_assinatura' }));
    await atualizar(cliente, loja);
    expect(cliente.baixarAssinado).not.toHaveBeenCalled();
    expect(loja.dados['sim-1'].pdfAssinadoEm).toBeUndefined();
  });

  it('falha ao baixar não derruba a atualização: o status concluído é gravado e o PDF fica para a próxima', async () => {
    const loja = lojaEmMemoria(andamento());
    const cliente = clienteFalso(vi.fn().mockResolvedValue(envelopeConcluido), vi.fn().mockRejectedValue(new Error('rede')));
    const r = await atualizar(cliente, loja);
    expect(r.status).toBe(200);
    expect(loja.dados['sim-1'].status).toBe('assinado');
    expect(loja.dados['sim-1'].pdfAssinadoEm).toBeUndefined();
    // Na próxima atualização, o PDF que faltou é baixado.
    const ok = clienteFalso(vi.fn().mockResolvedValue(envelopeConcluido));
    await atualizar(ok, loja);
    expect(ok.baixarAssinado).toHaveBeenCalledTimes(1);
    expect(loja.dados['sim-1'].pdfAssinadoEm).toBe('2026-11-26T12:00:00Z');
  });
});
