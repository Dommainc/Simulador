import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mesesRecentes, nomeDoMes, normalizarMetas, paraCentavos, percentual, primeiroDoMes } from '@/lib/metas';

describe('metas: meses', () => {
  it('o mês vem no horário de Brasília', () => {
    // 1º de janeiro às 01h UTC ainda é 31 de dezembro em Brasília.
    expect(primeiroDoMes(new Date('2027-01-01T01:00:00Z'))).toBe('2026-12-01');
    expect(primeiroDoMes(new Date('2026-12-18T12:00:00Z'))).toBe('2026-12-01');
  });

  it('lista os últimos meses, virando o ano', () => {
    expect(mesesRecentes(3, new Date('2027-01-10T12:00:00Z'))).toEqual(['2027-01-01', '2026-12-01', '2026-11-01']);
  });

  it('escreve o nome do mês', () => {
    expect(nomeDoMes('2026-12-01')).toBe('dezembro de 2026');
  });
});

describe('metas: meta x atingido', () => {
  it('calcula o percentual e limita a barra a 100', () => {
    expect(percentual(500, 1000)).toEqual({ pct: 50, barra: 50 });
    expect(percentual(1500, 1000)).toEqual({ pct: 150, barra: 100 });
    expect(percentual(1, 3)).toEqual({ pct: 33.3, barra: 33.3 });
  });

  it('sem meta, não há percentual', () => {
    expect(percentual(10, 0)).toEqual({ pct: null, barra: 0 });
  });

  it('converte reais em centavos sem negativos', () => {
    expect(paraCentavos(1234567.89)).toBe(123456789);
    expect(paraCentavos(-5)).toBe(0);
  });

  it('normaliza o que vem do banco (números como texto, percentual nulo)', () => {
    const [m] = normalizarMetas([{ gerente_user_id: 'g', gerente_nome: 'Ana', vgv_meta_centavos: '100000', qtd_meta: 2, vgv_atingido_centavos: '50000', qtd_atingida: 1, pct_vgv: '50.0', pct_qtd: null }]);
    expect(m).toEqual({ gerente_user_id: 'g', gerente_nome: 'Ana', vgv_meta_centavos: 100000, qtd_meta: 2, vgv_atingido_centavos: 50000, qtd_atingida: 1, pct_vgv: 50, pct_qtd: null });
    expect(normalizarMetas(null)).toEqual([]);
  });
});

describe('metas: regra no banco (migração)', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261218e_metas_gerente.sql'), 'utf8');

  it('cada pré-cadastro conta uma vez: a que gerou a reserva, senão a última aprovada, senão a última criada', () => {
    expect(sql).toContain('SELECT DISTINCT ON (c.pre)');
    expect(sql).toContain('ORDER BY c.pre, c.gerou_reserva DESC, c.aprovada DESC, c.aprovado_em DESC NULLS LAST, c.created_at DESC');
  });

  it('VGV é o valor de venda menos o desconto, e canceladas não contam', () => {
    expect(sql).toMatch(/COALESCE\(s\.valor_venda, 0\)\s+- CASE WHEN \(s\.dados_completos->'simulation_params'->>'discount'\)/);
    expect(sql).toContain("s.status <> 'cancelada'");
  });

  it('o mês da venda é o de Brasília', () => {
    expect(sql).toContain("(s.cv_vendido_em AT TIME ZONE 'America/Sao_Paulo')::date");
  });

  it('só quem gerencia todas grava; o gerente vê só a própria linha', () => {
    expect(sql).toMatch(/metas_gerente_insert[\s\S]*simulacoes\.gerenciar_todas/);
    expect(sql).toContain('AND (q.ve_todos OR l.user_id = q.uid)');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.vendas_do_mes(DATE) FROM PUBLIC, anon, authenticated;');
  });
});
