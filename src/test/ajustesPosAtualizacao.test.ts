import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

describe('ajustes pedidos após a atualização', () => {
  it('o PDF da intenção traz a imobiliária nos dados do intermediador', () => {
    const pdf = ler('src/lib/pdfGenerator.ts');
    expect(pdf).toContain("campoAjustado('Imobiliária:', inter.imobiliaria_name || '—'");
  });

  it('o termo de ciência recebe a providência e o prazo de cada pendência', () => {
    const pdf = ler('src/lib/pdfGenerator.ts');
    expect(pdf).toContain('detalhe: detalheDoPdf(data),');
    expect(ler('src/components/wizard/steps/SummaryStep.tsx')).toContain('pendenciasDetalhe: simulation_params.pendencias_detalhe,');
    expect(ler('src/components/wizard/steps/CalculationsStep.tsx')).toContain('pendenciasDetalhe: simulation_params.pendencias_detalhe,');
  });
});
