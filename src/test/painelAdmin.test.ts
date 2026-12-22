import { describe, it, expect } from 'vitest';
import { agruparPorArea, itensVisiveis, resolverAberto, type ContextoPainel } from '@/lib/painelAdmin';
import type { Permissao } from '@/lib/permissoes';

const ctx = (perms: Permissao[], extra: Partial<ContextoPainel> = {}): ContextoPainel => ({
  pode: (p) => perms.includes(p),
  gereComissoes: false,
  configuraReserva: false,
  ...extra,
});

const ADMIN: Permissao[] = [
  'usuarios.gerenciar', 'usuarios.atribuir_perfil', 'perfis.gerenciar', 'times.ver', 'sincronizacao.executar',
  'simulacoes.ver_todas', 'conferencia_cv.ver', 'empreendimentos.gerenciar', 'cca.gerenciar',
];

describe('itens do painel administrativo', () => {
  it('administrador vê todas as áreas; comissões e reserva dependem do contexto', () => {
    const sem = itensVisiveis(ctx(ADMIN)).map((i) => i.id);
    expect(sem).toEqual(['geral', 'usuarios', 'perfis', 'times', 'simulacoes', 'conferencia', 'metas', 'empreendimentos', 'cca', 'cv']);
    const com = itensVisiveis(ctx(ADMIN, { gereComissoes: true, configuraReserva: true }));
    expect(com.map((i) => i.id)).toEqual([
      'geral', 'usuarios', 'perfis', 'times', 'simulacoes', 'conferencia', 'reservas', 'metas', 'empreendimentos', 'cca', 'cv', 'sienge',
      'regras', 'beneficiarios', 'empresas', 'fixos',
    ]);
    expect(com.find((i) => i.id === 'cv')?.partes.map((p) => p.id)).toEqual(['sincronizacao', 'comissoes']);
  });

  it('quem só atribui perfil vê Usuários sem a parte Corretores', () => {
    const itens = itensVisiveis(ctx(['usuarios.atribuir_perfil']));
    expect(itens.map((i) => i.id)).toEqual(['geral', 'usuarios']);
    expect(itens[1].partes.map((p) => p.id)).toEqual(['todos']);
  });

  it('Times exige ver times e sincronizar; áreas vazias somem do agrupamento', () => {
    expect(itensVisiveis(ctx(['times.ver'])).map((i) => i.id)).toEqual(['geral']);
    const grupos = agruparPorArea(itensVisiveis(ctx(['cca.gerenciar'])));
    expect(grupos.map((g) => g.area.id)).toEqual(['inicio', 'cadastros']);
  });
});

describe('item aberto pela URL', () => {
  const itens = itensVisiveis(ctx(ADMIN, { gereComissoes: true, configuraReserva: true }));
  const abre = (aba: string | null, sub: string | null = null) => {
    const r = resolverAberto(aba, sub, itens);
    return [r.item?.id, r.parte];
  };

  it('sem aba abre a Visão geral', () => {
    expect(abre(null)).toEqual(['geral', undefined]);
  });

  it('nomes novos abrem o item e a parte pedidos', () => {
    expect(abre('reservas')).toEqual(['reservas', undefined]);
    expect(abre('usuarios', 'corretores')).toEqual(['usuarios', 'corretores']);
    expect(abre('cv', 'xyz')).toEqual(['cv', 'sincronizacao']);
  });

  it('links do painel antigo continuam abrindo no lugar novo', () => {
    expect(abre('corretores')).toEqual(['usuarios', 'corretores']);
    expect(abre('usuarios')).toEqual(['usuarios', 'todos']);
    expect(abre('sincronizacao')).toEqual(['cv', 'sincronizacao']);
    expect(abre('parametros')).toEqual(['reservas', undefined]);
    expect(abre('cv', 'reserva')).toEqual(['reservas', undefined]);
    expect(abre('conferencia-cv')).toEqual(['conferencia', undefined]);
    expect(abre('comissoes')).toEqual(['regras', undefined]);
    expect(abre('comissoes', 'centros-custo')).toEqual(['empresas', undefined]);
    expect(abre('comissoes', 'cv')).toEqual(['cv', 'comissoes']);
  });

  it('item que a pessoa não vê cai na Visão geral', () => {
    const corretor = itensVisiveis(ctx(['cca.gerenciar']));
    expect(resolverAberto('perfis', null, corretor).item?.id).toBe('geral');
  });
});
