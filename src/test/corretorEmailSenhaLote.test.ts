import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planejarLote, resumirLote } from '@/lib/acoesEmLote';
import { validarTrocaSenha, traduzirErroSenha } from '@/lib/trocaSenha';
import { corretorVinculado, nomeDoCorretor, soCorretorVinculado } from '@/lib/corretorVinculado';
import { montarAssuntoDecisao, montarCorpoDecisao } from '../../supabase/functions/_shared/emailDecisao';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

describe('corretor vinculado', () => {
  it('grava o escolhido; sem escolha, o próprio corretor; gerente/ADM sem escolha fica sem vínculo', () => {
    expect(corretorVinculado('c1', 'g1', 'time')).toBe('c1');
    expect(corretorVinculado(null, 'c1', 'proprias')).toBe('c1');
    expect(corretorVinculado(undefined, 'g1', 'time')).toBeNull();
    expect(corretorVinculado('', 'a1', 'todas')).toBeNull();
  });

  it('coluna Corretor: conta vinculada, senão nome digitado, senão traço', () => {
    expect(nomeDoCorretor('c1', { c1: 'Ana' }, 'Outro')).toBe('Ana');
    expect(nomeDoCorretor(null, {}, ' Bruno ')).toBe('Bruno');
    expect(nomeDoCorretor('c9', {}, '')).toBe('—');
  });

  it('só leitura apenas para o corretor que não é o autor', () => {
    expect(soCorretorVinculado({ user_id: 'g1', corretor_user_id: 'c1' }, 'c1', 'proprias')).toBe(true);
    expect(soCorretorVinculado({ user_id: 'c1', corretor_user_id: 'c1' }, 'c1', 'proprias')).toBe(false);
    expect(soCorretorVinculado({ user_id: 'g1', corretor_user_id: 'c1' }, 'g1', 'time')).toBe(false);
    expect(soCorretorVinculado({ user_id: 'x', corretor_user_id: 'c1' }, 'c1', 'todas')).toBe(false);
  });

  it('Meus registros busca também as simulações em que o usuário é o corretor vinculado', () => {
    const registros = ler('src/pages/MeusRegistros.tsx');
    expect(registros).toContain('query.or(`user_id.eq.${user.id},corretor_user_id.eq.${user.id}`)');
    expect(registros).toContain('corretor_user_id.eq.${user.id}`)');
    expect(registros).toContain("supabase.rpc('nomes_participantes'");
  });

  it('o wizard grava a coluna e fica somente leitura para o corretor vinculado', () => {
    expect(ler('src/components/wizard/steps/SummaryStep.tsx'))
      .toContain('corretor_user_id: corretorVinculado(intermediary.corretor_user_id || corretorAnterior, autorDaSimulacao, escopoDeSimulacoes(can))');
    expect(ler('src/components/wizard/ProposalWizard.tsx')).toContain('soVinculado ||');
  });
});

describe('migração do corretor vinculado e do aviso de decisão', () => {
  const sql = ler('supabase/migrations/20261116100000_corretor_vinculado_e_aviso_decisao.sql');

  it('leitura inclui o corretor vinculado; update e delete não mudam', () => {
    expect(sql).toContain('OR (auth.uid() = corretor_user_id)');
    expect(sql).not.toMatch(/ALTER POLICY simulacoes_update/);
    expect(sql).not.toMatch(/ALTER POLICY simulacoes_delete/);
  });

  it('trava o vínculo ao time de quem criou', () => {
    expect(sql).toContain('CREATE TRIGGER trg_checa_corretor_vinculado');
    expect(sql).toContain('v_time_autor = v_time_corretor');
  });

  it('aviso de decisão começa desligado e só chega ao autor e ao corretor', () => {
    expect(sql).toContain("VALUES ('decisao_modo', 'desligado')");
    expect(sql).toContain("COALESCE((SELECT c.valor FROM public.notificacoes_config c WHERE c.chave = 'decisao_modo'), 'desligado')");
    expect(sql).toContain('WHERE p.user_id IN (p_autor, p_corretor)');
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.destinatarios_decisao(UUID, UUID) FROM PUBLIC, anon, authenticated');
  });
});

describe('e-mail de decisão', () => {
  const base = {
    clienteNome: 'Maria <b>',
    empreendimento: 'Residencial Teste',
    unidade: 'BL 01 · 101',
    valorVenda: 250000,
    decididoPor: 'Aprovador',
    decididoEm: new Date('2026-11-16T15:00:00Z'),
    motivo: null,
  };

  it('assunto diz o resultado', () => {
    expect(montarAssuntoDecisao('aprovada', 'Maria')).toBe('Simulação aprovada: Maria');
    expect(montarAssuntoDecisao('rejeitada', 'Maria')).toBe('Simulação reprovada: Maria');
  });

  it('reprovação leva o motivo; aprovação não; o HTML é escapado', () => {
    const reprovada = montarCorpoDecisao({ ...base, decisao: 'rejeitada', motivo: 'Renda insuficiente' }, 'https://x/dashboard');
    expect(reprovada).toContain('Renda insuficiente');
    expect(reprovada).toContain('Reprovada por');
    expect(reprovada).toContain('Maria &lt;b&gt;');
    const aprovada = montarCorpoDecisao({ ...base, decisao: 'aprovada' }, 'https://x/dashboard');
    expect(aprovada).not.toContain('Motivo');
    expect(aprovada).toContain('Aprovada por');
  });
});

describe('troca de senha', () => {
  it('valida os campos na ordem', () => {
    expect(validarTrocaSenha({ atual: '', nova: 'abcdefgh', confirmacao: 'abcdefgh' })).toBe('Informe a senha atual.');
    expect(validarTrocaSenha({ atual: 'x', nova: 'curta', confirmacao: 'curta' })).toMatch(/pelo menos 8/);
    expect(validarTrocaSenha({ atual: 'abcdefgh', nova: 'abcdefgh', confirmacao: 'abcdefgh' })).toMatch(/diferente/);
    expect(validarTrocaSenha({ atual: 'x', nova: 'abcdefgh', confirmacao: 'abcdefgX' })).toMatch(/confirmação/);
    expect(validarTrocaSenha({ atual: 'x', nova: 'abcdefgh', confirmacao: 'abcdefgh' })).toBeNull();
  });

  it('traduz os erros do Supabase', () => {
    expect(traduzirErroSenha('New password should be different from the old password.')).toMatch(/diferente/);
    expect(traduzirErroSenha('Password is known to be weak')).toMatch(/fraca/);
    expect(traduzirErroSenha('qualquer')).toMatch(/Não foi possível/);
  });
});

describe('ações em lote', () => {
  const sims = [
    { id: '1', status: 'aguardando_aprovacao', user_id: 'a', cliente_nome: 'A' },
    { id: '2', status: 'aprovada', user_id: 'b', cliente_nome: 'B' },
    { id: '3', status: 'rascunho', user_id: 'adm', cliente_nome: 'C' },
    { id: '4', status: null, user_id: 'b', cliente_nome: 'D' },
  ];
  const adm = { usuarioId: 'adm', podeAprovar: true, podeCancelarAprovada: true, podeExcluirDeTerceiros: true };

  it('aprovar e reprovar só pegam as aguardando aprovação', () => {
    const plano = planejarLote('aprovar', sims, adm);
    expect(plano.aplicar.map((s) => s.id)).toEqual(['1']);
    expect(plano.ignoradas.map((i) => i.motivo)).toContain('está aprovada');
    expect(planejarLote('reprovar', sims, { ...adm, podeAprovar: false }).aplicar).toEqual([]);
  });

  it('cancelar só pega aprovadas', () => {
    expect(planejarLote('cancelar', sims, adm).aplicar.map((s) => s.id)).toEqual(['2']);
    expect(planejarLote('cancelar', sims, { ...adm, podeCancelarAprovada: false }).aplicar).toEqual([]);
  });

  it('excluir: tudo com a permissão de terceiros; sem ela, só os próprios rascunhos', () => {
    expect(planejarLote('excluir', sims, adm).aplicar).toHaveLength(4);
    const semTerceiros = planejarLote('excluir', sims, { ...adm, podeExcluirDeTerceiros: false });
    expect(semTerceiros.aplicar.map((s) => s.id)).toEqual(['3']);
    expect(semTerceiros.ignoradas.find((i) => i.simulacao.id === '2')?.motivo).toBe('é de outro usuário');
  });

  it('resumo no plural certo', () => {
    expect(resumirLote('aprovar', 8, 1, 1)).toBe('8 aprovadas · 1 ignorada · 1 falhou');
    expect(resumirLote('excluir', 1, 0, 0)).toBe('1 excluída');
  });

  it('a barra de lote em Meus registros só aparece para ADM', () => {
    expect(ler('src/pages/MeusRegistros.tsx')).toContain("const podeLote = can('simulacoes.gerenciar_todas');");
  });
});
