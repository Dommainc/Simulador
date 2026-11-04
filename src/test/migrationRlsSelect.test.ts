import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// A migration envolve has_permission(...) em (select ...) nas políticas RLS.
// Estes testes garantem a forma do arquivo; a equivalência de acesso foi conferida
// no banco (ver o relatório da sessão), porque exige o banco em execução.
const bruto = readFileSync(join(process.cwd(), 'supabase/migrations/20261104120000_rls_has_permission_select.sql'), 'utf-8');
// Sem comentários: o cabeçalho cita has_permission(...) em texto.
const sql = bruto.split('\n').filter((linha) => !linha.startsWith('--')).join('\n');
// Cada comando termina em ';' no fim de linha; o EXISTS de uma política ocupa várias linhas.
const comandos = sql.split(/;\s*\n/).map((c) => c.trim()).filter((c) => c.startsWith('ALTER POLICY'));

describe('migration: has_permission em (select ...) nas políticas RLS', () => {
  it('altera apenas políticas, dentro de uma transação', () => {
    expect(comandos.length).toBe(23);
    expect(sql).toContain('BEGIN;');
    expect(sql).toContain('COMMIT;');
    expect(sql).not.toMatch(/^(CREATE|DROP|INSERT|DELETE|UPDATE) /m);
  });

  it('toda chamada a has_permission está dentro de (select ...)', () => {
    const chamadas = sql.match(/has_permission\(/g)?.length ?? 0;
    const embrulhadas = sql.match(/\(select (public\.)?has_permission\(/g)?.length ?? 0;
    expect(chamadas).toBeGreaterThan(0);
    expect(embrulhadas).toBe(chamadas);
  });

  it('não embrulha duas vezes', () => {
    expect(sql).not.toContain('(select (select');
  });

  it('cada comando tem parênteses balanceados', () => {
    for (const comando of comandos) {
      const abre = (comando.match(/\(/g) ?? []).length;
      const fecha = (comando.match(/\)/g) ?? []).length;
      expect(abre, comando.slice(0, 80)).toBe(fecha);
    }
  });

  it('não altera as funções pode_aprovar e gerente_ve_simulacao', () => {
    expect(sql).not.toMatch(/\(select pode_aprovar/);
    expect(sql).not.toMatch(/\(select gerente_ve_simulacao/);
  });
});
