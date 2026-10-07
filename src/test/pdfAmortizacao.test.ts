import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Bug: o PDF mostrava sempre "SAC" no Resumo Financeiro, mesmo com PRICE na
 * simulação. Só a tela de Resumo passava `amortizationSystem` para o gerador;
 * Meus Registros, painel Simulações, Meu Time e Cálculos montavam o PdfData sem
 * o campo, e a tela de Aprovações entrega os dados crus (o sistema só existe em
 * approval_letter). Sem o campo, o gerador caía no padrão "SAC".
 */

const ler = (caminho: string) => readFileSync(join(process.cwd(), caminho), 'utf-8');

describe('PDF — sistema de amortização da simulação', () => {
  it('toda tela que monta o PdfData passa o sistema da carta de aprovação', () => {
    const telas = [
      ['src/components/wizard/steps/SummaryStep.tsx', 'amortizationSystem: approval_letter.amortization_system'],
      ['src/components/wizard/steps/CalculationsStep.tsx', 'amortizationSystem: approval_letter.amortization_system'],
      ['src/pages/MeusRegistros.tsx', 'amortizationSystem: d.approval_letter?.amortization_system'],
      ['src/pages/admin/AdminSimulacoes.tsx', 'amortizationSystem:   d.approval_letter?.amortization_system'],
      ['src/pages/GerenteMeuTime.tsx', 'amortizationSystem: d.approval_letter?.amortization_system'],
    ];
    for (const [arquivo, trecho] of telas) {
      expect(ler(arquivo), arquivo).toContain(trecho);
    }
  });

  it('o gerador lê o sistema também dos dados crus (tela de Aprovações) antes de cair no padrão', () => {
    const gerador = ler('src/lib/pdfGenerator.ts');
    expect(gerador).toContain(
      "data.amortizationSystem || (data as any).approval_letter?.amortization_system || 'SAC'"
    );
  });
});
