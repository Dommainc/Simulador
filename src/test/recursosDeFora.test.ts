import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

const ler = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function emProducao() {
  vi.stubEnv('DEV', false);
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_COMISSOES_BANCO', '');
  vi.resetModules();
}

describe('recursos que não vão para produção (build de produção)', () => {
  it('conferência e comissões ficam desligadas (a reserva no CV é conferida no build, abaixo)', async () => {
    await emProducao();
    const recursos = await import('@/lib/recursos');
    const comissoes = await import('@/lib/comissoes/banco');
    expect(recursos.conferenciaDisponivel).toBe(false);
    expect(recursos.comissoesLigadas).toBe(false);
    expect(comissoes.comissoesDisponivel).toBe(false);
  });

  it('quem só tem permissão de conferência ou de comissões não abre o painel administrativo', async () => {
    await emProducao();
    const { podeAcessarPainel } = await import('@/lib/permissoes');
    const so = (...ok: string[]) => (p: string) => ok.includes(p);
    expect(podeAcessarPainel(so('conferencia_cv.ver') as never)).toBe(false);
    expect(podeAcessarPainel(so('comissoes.lancar', 'comissoes.configurar') as never)).toBe(false);
    expect(podeAcessarPainel(so('usuarios.gerenciar') as never)).toBe(true);
  });

  it('a aba Conferência do painel fica invisível mesmo com a permissão', async () => {
    await emProducao();
    const { ITENS } = await import('@/lib/painelAdmin');
    const aba = ITENS.find((i) => i.id === 'conferencia')!;
    const ctx = { pode: () => true, gereComissoes: false, configuraReserva: false } as never;
    expect(aba.visivel!(ctx)).toBe(false);
  });

  it('no desenvolvimento tudo continua aparecendo', async () => {
    vi.stubEnv('DEV', true);
    vi.resetModules();
    const recursos = await import('@/lib/recursos');
    expect(recursos.conferenciaDisponivel).toBe(true);
    expect(recursos.comissoesLigadas).toBe(true);
  });

  it('em Meus Registros, "Conferir documentos" e o diálogo dependem do recurso', () => {
    const tela = ler('src/pages/MeusRegistros.tsx');
    expect(tela).toContain("conferenciaDisponivel && can('conferencia_cv.executar') && { label: 'Conferir documentos'");
    expect(tela).toContain('{conferenciaDisponivel && conferenciaAlvo && (');
  });
});
