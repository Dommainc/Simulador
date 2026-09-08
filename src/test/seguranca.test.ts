import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Testes de regressão sobre as correções da revisão de segurança de 08/09/2026.
 *
 * São verificações sobre o SQL da migration, não sobre o banco: o objetivo é
 * impedir que alguém recrie as policies mais tarde e deixe as brechas voltarem
 * sem ninguém perceber. Não substituem testar contra o banco de verdade.
 */

const migration = readFileSync(
  join(process.cwd(), 'supabase/migrations/20260908_seguranca_rls.sql'),
  'utf-8'
);

describe('migration de segurança', () => {
  it('recorta o gerente pelo time em vez de liberar todas as simulações', () => {
    // A brecha era has_role('gerente') solto, sem nenhuma condição junto.
    const select = migration.slice(
      migration.indexOf('CREATE POLICY "simulacoes_select"'),
      migration.indexOf('DROP POLICY IF EXISTS "simulacoes_update"')
    );
    expect(select).toContain("has_role(auth.uid(), 'gerente')");
    expect(select).toContain('gerente_ve_simulacao(auth.uid(), user_id)');
  });

  it('aplica o mesmo recorte no update, não só na leitura', () => {
    const update = migration.slice(migration.indexOf('CREATE POLICY "simulacoes_update"'));
    expect(update.slice(0, 600)).toContain('gerente_ve_simulacao(auth.uid(), user_id)');
  });

  it('gerente sem time não alcança ninguém', () => {
    // A função exige cvcrm_idtime preenchido dos dois lados; sem isso o EXISTS
    // é falso e o gerente fica restrito às próprias simulações.
    expect(migration).toContain('g.cvcrm_idtime IS NOT NULL');
  });

  it('dá ao admin permissão de UPDATE em profiles', () => {
    // Sem esta policy, as gravações do painel casavam com zero linhas e a tela
    // confirmava um salvamento que não aconteceu.
    expect(migration).toContain('CREATE POLICY "Admins podem atualizar qualquer perfil"');
    expect(migration).toMatch(/FOR UPDATE\s+USING \(has_role\(auth\.uid\(\), 'admin'\)\)/);
  });

  it('bloqueia aprovar e rejeitar a própria simulação', () => {
    const trigger = migration.slice(migration.indexOf('checa_transicao_status_simulacao'));
    expect(trigger).toContain("NEW.status IN ('aprovada', 'rejeitada')");
    expect(trigger).toContain('insufficient_privilege');
    // Precisa ser BEFORE UPDATE: a regra é sobre a transição, comparando OLD e NEW.
    expect(migration).toContain('BEFORE UPDATE ON public.simulacoes');
  });

  it('deixa o autor enviar para aprovação e voltar para rascunho', () => {
    // Só 'aprovada' e 'rejeitada' são barradas — bloquear as outras impediria o
    // corretor de trabalhar na própria simulação.
    const trigger = migration.slice(migration.indexOf('checa_transicao_status_simulacao'));
    expect(trigger).not.toContain("'aguardando_aprovacao', 'rascunho'");
    expect(trigger).toContain('IS NOT DISTINCT FROM OLD.status');
  });
});

describe('gravações do painel admin conferem linhas afetadas', () => {
  // O UPDATE barrado por RLS não gera erro no Postgres: casa com zero linhas e
  // volta como sucesso. Sem .select() e sem checar o retorno, a tela mente.
  const arquivos = [
    'src/pages/admin/AdminUsuarios.tsx',
    'src/pages/admin/AdminCorretores.tsx',
  ];

  for (const arquivo of arquivos) {
    it(`${arquivo} valida o retorno de cada update em profiles`, () => {
      const fonte = readFileSync(join(process.cwd(), arquivo), 'utf-8');
      const updatesEmProfiles = fonte.split("from('profiles')").slice(1).filter((t) => {
        const proximoBloco = t.slice(0, 400);
        return proximoBloco.includes('.update(');
      });

      expect(updatesEmProfiles.length).toBeGreaterThan(0);
      for (const bloco of updatesEmProfiles) {
        const trecho = bloco.slice(0, 700);
        expect(trecho).toContain(".select('user_id')");
        expect(trecho).toContain('length === 0');
      }
    });
  }
});
