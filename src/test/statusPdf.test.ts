import { beforeEach, describe, expect, it, vi } from 'vitest';
const consulta = vi.hoisted(() => ({ maybeSingle: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => consulta }) }) },
}));
import { simulacaoFoiCancelada } from '@/lib/statusPdf';
beforeEach(() => vi.clearAllMocks());

describe('status atual para PDF oficial', () => {
  it('detecta cancelamento mesmo para uma lista desatualizada', async () => {
    consulta.maybeSingle.mockResolvedValue({ data: { status: 'cancelada' }, error: null });
    expect(await simulacaoFoiCancelada('sim-1')).toBe(true);
  });
  it('preserva a emissão quando a simulação não foi cancelada', async () => {
    consulta.maybeSingle.mockResolvedValue({ data: { status: 'aprovada' }, error: null });
    expect(await simulacaoFoiCancelada('sim-1')).toBe(false);
  });
  it('não emite PDF oficial se a consulta de status falhar ou não encontrar a simulação', async () => {
    consulta.maybeSingle.mockResolvedValue({ data: null, error: { message: 'Falha' } });
    await expect(simulacaoFoiCancelada('sim-1')).rejects.toThrow();
    consulta.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(simulacaoFoiCancelada('sim-1')).rejects.toThrow();
  });
});
