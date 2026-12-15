import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Garantias da migration do interruptor da conferência automática. Ela só entra no banco com
 * autorização expressa, então o que importa (só Administrador altera, linha única, banco recusa
 * pedido com o agente desligado) é conferido no texto do SQL.
 */
const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261201d_conferencia_cv_config.sql'), 'utf-8');

describe('migration do interruptor da conferência', () => {
  it('é atômica', () => {
    expect(sql).toMatch(/^BEGIN;$/m);
    expect(sql).toMatch(/^COMMIT;$/m);
  });

  it('cria a permissão de configurar e concede só a Administrador', () => {
    expect(sql).toContain("'conferencia_cv.configurar'");
    expect(sql).toMatch(/WHERE nome = 'Administrador'\s*\nON CONFLICT DO NOTHING/);
    expect(sql).not.toMatch(/'Backoffice'|'Corretor'|'Gerente House'|'Diretor de Vendas'/);
  });

  it('guarda uma única linha de configuração, ligada por padrão', () => {
    expect(sql).toContain('id             BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id)');
    expect(sql).toMatch(/INSERT INTO public\.conferencia_cv_config \(id, ativo\) VALUES \(TRUE, TRUE\)/);
  });

  it('liga o RLS, só configurar altera e ninguém insere nem apaga', () => {
    expect(sql).toContain('ALTER TABLE public.conferencia_cv_config ENABLE ROW LEVEL SECURITY');
    const alterar = sql.slice(sql.indexOf('CREATE POLICY "conferencia_config_alterar"'), sql.indexOf('-- 3.'));
    expect(alterar).toContain('FOR UPDATE TO authenticated');
    expect(alterar.match(/'conferencia_cv\.configurar'/g)).toHaveLength(2); // USING e WITH CHECK
    const politicasDaConfig = sql.slice(sql.indexOf('ALTER TABLE public.conferencia_cv_config'), sql.indexOf('-- 3.'));
    expect(politicasDaConfig).not.toMatch(/FOR\s+(INSERT|DELETE|ALL)/i);
  });

  it('quem vê, executa ou configura consegue ler o interruptor', () => {
    const ler = sql.slice(sql.indexOf('CREATE POLICY "conferencia_config_ler"'), sql.indexOf('CREATE POLICY "conferencia_config_alterar"'));
    for (const p of ['conferencia_cv.ver', 'conferencia_cv.executar', 'conferencia_cv.configurar']) {
      expect(ler).toContain(`'${p}'`);
    }
  });

  it('quem liga ou desliga fica registrado pelo banco, não pelo cliente', () => {
    expect(sql).toContain('NEW.atualizado_por := auth.uid()');
    expect(sql).toContain('BEFORE UPDATE ON public.conferencia_cv_config');
  });

  it('desligada (ou sem linha de configuração), o banco recusa pedido novo', () => {
    const criar = sql.slice(sql.indexOf('CREATE POLICY "conferencia_pedidos_criar"'));
    expect(criar).toContain("status = 'pendente'");
    expect(criar).toContain("'conferencia_cv.executar'");
    expect(criar).toContain('COALESCE((SELECT ativo FROM public.conferencia_cv_config WHERE id), FALSE)');
  });
});
