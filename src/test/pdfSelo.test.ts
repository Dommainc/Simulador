import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * O PDF oficial (com o selo de aprovação) só pode sair de simulação aprovada.
 * Antes, o painel administrativo, o Meu Time e os Cálculos chamavam o gerador
 * sem a marca d'água, e qualquer simulação saía com o selo.
 */

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

describe('PDF: selo só para simulação aprovada', () => {
  it("painel administrativo e Meu Time geram marca d'água fora do status aprovada", () => {
    expect(ler('src/pages/admin/AdminSimulacoes.tsx')).toContain("}, s.status === 'cancelada' || (s.status !== 'aprovada' && !can('simulacoes.gerenciar_todas')));");
    expect(ler('src/pages/GerenteMeuTime.tsx')).toContain("}, s.status === 'cancelada' || (s.status !== 'aprovada' && !can('simulacoes.gerenciar_todas')));");
    const registros = ler('src/pages/MeusRegistros.tsx');
    expect(registros).toContain("s.status !== 'cancelada'");
    expect(registros).toContain("((s.status || 'rascunho') === 'aprovada' || can('simulacoes.gerenciar_todas'))");
    expect(registros).toContain("podeBaixarOficial(simulacao) && !intencaoAssinada(simulacao) && { label: 'Baixar PDF oficial'");
  });

  it("Cálculos gera sempre a prévia com marca d'água", () => {
    const calc = ler('src/components/wizard/steps/CalculationsStep.tsx');
    expect(calc).toContain('modalidade: simulation_params.modalidade,');
    expect(calc).toContain('}, true);');
  });

  it('o Meu Time busca o status da simulação', () => {
    expect(ler('src/pages/GerenteMeuTime.tsx')).toContain('created_at, status, dados_completos');
  });
});
