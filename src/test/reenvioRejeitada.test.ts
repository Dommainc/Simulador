import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const resumo = readFileSync(join(process.cwd(), 'src/components/wizard/steps/SummaryStep.tsx'), 'utf-8');

describe('simulação rejeitada pode ser corrigida e reenviada', () => {
  it('o Resumo não trata a rejeitada como já enviada (o botão de enviar continua disponível)', () => {
    const inicio = resumo.indexOf('Inicializa sentForApproval');
    const trecho = resumo.slice(inicio, resumo.indexOf('}, [initialSimulationId]);', inicio));
    expect(trecho).toContain("['aguardando_aprovacao', 'aprovada', 'cancelada']");
    expect(trecho).not.toMatch(/\[[^\]]*'rejeitada'[^\]]*\]\.includes/);
  });

  it('o reenvio grava a transição completa, limpando o motivo da rejeição anterior', () => {
    expect(resumo).toContain(".update(patchEnviarParaAprovacao())");
    expect(resumo).not.toContain(".update({ status: 'aguardando_aprovacao' })");
  });
});
