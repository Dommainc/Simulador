import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { podeCancelarSimulacao, validarMotivoCancelamento } from '@/lib/cancelarSimulacao';
import type { Permissao } from '@/lib/permissoes';

const pode = (...permissoes: Permissao[]) => (p: Permissao) => permissoes.includes(p);

describe('cancelamento administrativo', () => {
  it('exige os dois acessos administrativos e uma simulação aprovada', () => {
    const admin = pode('simulacoes.gerenciar_todas', 'simulacoes.cancelar_aprovada');
    expect(podeCancelarSimulacao(admin, 'aprovada')).toBe(true);
    expect(podeCancelarSimulacao(pode('simulacoes.gerenciar_todas'), 'aprovada')).toBe(false);
    expect(podeCancelarSimulacao(pode('simulacoes.cancelar_aprovada'), 'aprovada')).toBe(false);
    expect(podeCancelarSimulacao(pode('simulacoes.aprovar'), 'aprovada')).toBe(false);
    for (const status of ['rascunho', 'rejeitada', 'aguardando_aprovacao', 'cancelada', undefined]) {
      expect(podeCancelarSimulacao(admin, status)).toBe(false);
    }
  });

  it('exige motivo não vazio, com limite e sem espaços nas pontas', () => {
    expect(() => validarMotivoCancelamento('   ')).toThrow();
    expect(() => validarMotivoCancelamento('a'.repeat(501))).toThrow();
    expect(validarMotivoCancelamento('  Desistência do cliente  ')).toBe('Desistência do cliente');
    expect(validarMotivoCancelamento('a'.repeat(500))).toHaveLength(500);
  });
});

describe('proteções do script de banco (preparado, não aplicado)', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261027201745_cancelar_simulacao_aprovada.sql'), 'utf8');
  it('exige permissão no banco e origem aprovada, inclusive fora da interface', () => {
    expect(sql).toContain("OLD.status IS DISTINCT FROM 'aprovada'");
    expect(sql).toContain("auth.uid() IS NULL");
    expect(sql).toContain("NOT public.has_permission(auth.uid(), 'simulacoes.cancelar_aprovada')");
    expect(sql).toContain("NOT public.has_permission(auth.uid(), 'simulacoes.gerenciar_todas')");
    expect(sql).toContain('BEFORE INSERT OR UPDATE ON public.simulacoes');
  });
  it('preserva a aprovação, bloqueia reabertura e registra autor/data no servidor', () => {
    expect(sql).toContain("IF OLD.status = 'cancelada' THEN");
    expect(sql).toContain("NEW.cancelado_por := auth.uid()");
    expect(sql).toContain('NEW.cancelado_em := now()');
    expect(sql).not.toMatch(/NEW\.aprovado_(por|em)\s*:=/);
    expect(sql).toContain("NEW.id, 'cancelada', NEW.cancelado_por, v_nome, NEW.motivo_cancelamento");
    expect(sql).not.toContain('EXCEPTION WHEN');
  });
  it('não altera simulações existentes e concede a permissão somente ao Administrador', () => {
    expect(sql).not.toMatch(/UPDATE public\.simulacoes\s+SET/);
    expect(sql).toContain("WHERE nome = 'Administrador'");
    expect(sql).toContain("p.nome <> 'Administrador'");
    expect(sql).toContain('BEGIN;');
    expect(sql).toContain('COMMIT;');
  });
});
