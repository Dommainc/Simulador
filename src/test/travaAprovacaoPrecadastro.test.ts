import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ler = (c: string) => readFileSync(join(process.cwd(), c), 'utf-8');

// A regra (quem precisa de pré-cadastro para ir para aprovação) mora em motivoQueImpedeEnvio;
// as telas só chamam essa função antes de gravar a transição.
describe('trava de envio para aprovação sem pré-cadastro', () => {
  const resumo = ler('src/components/wizard/steps/SummaryStep.tsx');
  const registros = ler('src/pages/MeusRegistros.tsx');

  it('o resumo confere o motivo antes de gravar a transição', () => {
    const handler = resumo.slice(resumo.indexOf('const handleEnviarAprovacao'), resumo.indexOf('const handleNewSimulation'));
    expect(handler).toContain('motivoQueImpedeEnvio(');
    expect(handler.indexOf('motivoQueImpedeEnvio(')).toBeLessThan(handler.indexOf('patchEnviarParaAprovacao()'));
  });

  it('a lista de simulações também confere o motivo antes de enviar', () => {
    const handler = registros.slice(registros.indexOf('const handleEnviarAprovacao'), registros.indexOf('// Ver o PDF na própria tela'));
    expect(handler).toContain('motivoQueImpedeEnvio(');
    expect(handler.indexOf('motivoQueImpedeEnvio(')).toBeLessThan(handler.indexOf('patchEnviarParaAprovacao()'));
  });

  it('o botão não fica travado pelo pré-cadastro: a mensagem aparece ao clicar', () => {
    expect(resumo).toContain('disabled={isSendingApproval || !savedSimulationId || (temPrecadastro && (precadastroPendente || precadastroNaoVerificado))}');
    expect(resumo).not.toContain('!temPrecadastro');
  });

  it('a exceção é só para Venda Futura, e o erro do banco vira a mensagem de pré-cadastro', () => {
    const migracao = ler('supabase/migrations/20261211_trava_precadastro_venda_futura.sql');
    expect(migracao).toContain("<> 'futura'");
    expect(resumo).toContain('mensagemDoErroDeEnvio(erro)');
  });
});
