import { describe, it, expect, vi } from 'vitest';
import { acompanharAssinaturas } from '@/lib/acompanharAssinaturas';
import type { AssinaturaSimulacao } from '@/lib/assinatura';

const a = (status: AssinaturaSimulacao['status'], quem: ('assinado' | 'enviado')[]): AssinaturaSimulacao => ({
  envelopeId: `env-${status}`,
  status,
  enviadoEm: '2026-11-26T10:00:00Z',
  signatarios: quem.map((s, i) => ({ ordem: i + 1, nome: `C${i + 1}`, email: `c${i + 1}@x.com`, status: s, assinadoEm: null })),
});

describe('acompanhamento automático das assinaturas', () => {
  it('só consulta o que está em andamento', async () => {
    const consultar = vi.fn().mockResolvedValue(a('em_assinatura', ['assinado', 'enviado']));
    await acompanharAssinaturas(
      { s1: a('em_assinatura', ['enviado', 'enviado']), s2: a('assinado', ['assinado']), s3: a('recusado', ['enviado']) },
      consultar,
      vi.fn(),
      vi.fn(),
    );
    expect(consultar).toHaveBeenCalledTimes(1);
    expect(consultar).toHaveBeenCalledWith('s1');
  });

  it('avisa quando o envelope acaba de ficar completo, e só então', async () => {
    const aoCompletar = vi.fn();
    const aoAtualizar = vi.fn();
    await acompanharAssinaturas(
      { s1: a('em_assinatura', ['assinado', 'enviado']), s2: a('em_assinatura', ['enviado', 'enviado']) },
      vi.fn(async (id: string) => (id === 's1' ? a('assinado', ['assinado', 'assinado']) : a('em_assinatura', ['assinado', 'enviado']))),
      aoAtualizar,
      aoCompletar,
    );
    expect(aoAtualizar).toHaveBeenCalledTimes(2);
    expect(aoCompletar).toHaveBeenCalledTimes(1);
    expect(aoCompletar.mock.calls[0][0]).toBe('s1');
  });

  it('erro em uma simulação não interrompe as outras', async () => {
    const aoCompletar = vi.fn();
    await acompanharAssinaturas(
      { s1: a('em_assinatura', ['enviado', 'enviado']), s2: a('em_assinatura', ['assinado', 'enviado']) },
      vi.fn(async (id: string) => {
        if (id === 's1') throw new Error('rede');
        return a('assinado', ['assinado', 'assinado']);
      }),
      vi.fn(),
      aoCompletar,
    );
    expect(aoCompletar).toHaveBeenCalledTimes(1);
    expect(aoCompletar.mock.calls[0][0]).toBe('s2');
  });
});
