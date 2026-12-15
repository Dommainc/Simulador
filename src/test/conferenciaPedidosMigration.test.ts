import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Garantias da migration dos pedidos de conferência. Ela é escrita aqui e só entra no banco com
 * autorização expressa, então o que importa (RLS, fila sem duplicidade, ninguém altera pedido
 * pelo navegador) é conferido no texto do SQL.
 */
const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261201c_conferencia_cv_pedidos.sql'), 'utf-8');

describe('migration dos pedidos de conferência', () => {
  it('é atômica', () => {
    expect(sql).toMatch(/^BEGIN;$/m);
    expect(sql).toMatch(/^COMMIT;$/m);
  });

  it('cria a permissão de executar e concede só a Administrador e Backoffice', () => {
    expect(sql).toContain("'conferencia_cv.executar'");
    expect(sql).toContain("nome IN ('Administrador', 'Administrador e aprovador', 'Backoffice')");
    expect(sql).not.toMatch(/'Corretor'|'Gerente House'|'Diretor de Vendas'/);
  });

  it('só permite um pedido ativo por pré-cadastro', () => {
    expect(sql).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS conferencias_cv_pedidos_um_ativo[\s\S]*?WHERE status IN \('pendente', 'executando'\)/);
  });

  it('liga o RLS e não dá a usuário nenhum UPDATE nem DELETE', () => {
    expect(sql).toContain('ALTER TABLE public.conferencias_cv_pedidos ENABLE ROW LEVEL SECURITY');
    expect(sql).not.toMatch(/FOR\s+(UPDATE|DELETE|ALL)/i);
  });

  it('a criação exige a permissão, o próprio usuário e status pendente', () => {
    const criar = sql.slice(sql.indexOf('CREATE POLICY "conferencia_pedidos_criar"'));
    expect(criar).toContain('FOR INSERT TO authenticated');
    expect(criar).toContain('solicitado_por = (SELECT auth.uid())');
    expect(criar).toContain("status = 'pendente'");
    expect(criar).toContain("'conferencia_cv.executar'");
  });

  it('a leitura pede conferencia_cv.ver ou ser o autor com a permissão de executar', () => {
    const ver = sql.slice(sql.indexOf('CREATE POLICY "conferencia_pedidos_ver"'), sql.indexOf('CREATE POLICY "conferencia_pedidos_proprios"'));
    expect(ver).toContain("'conferencia_cv.ver'");
    const proprios = sql.slice(sql.indexOf('CREATE POLICY "conferencia_pedidos_proprios"'), sql.indexOf('CREATE POLICY "conferencia_pedidos_criar"'));
    expect(proprios).toContain('solicitado_por = (SELECT auth.uid())');
    expect(proprios).toContain("'conferencia_cv.executar'");
  });

  it('não guarda dado do cliente no pedido', () => {
    const tabela = sql.slice(sql.indexOf('CREATE TABLE IF NOT EXISTS public.conferencias_cv_pedidos'), sql.indexOf('ALTER TABLE'));
    expect(tabela).not.toMatch(/cpf|nome_cliente|cliente_nome|renda|documento/i);
  });
});
