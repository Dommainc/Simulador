import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

describe('assinatura na tela (inspeção de fonte)', () => {
  const registros = ler('src/pages/MeusRegistros.tsx');
  const acoes = ler('src/components/simulacoes/SimulacaoAcoesDialog.tsx');
  const resumo = ler('src/components/wizard/steps/SummaryStep.tsx');
  const dialogo = ler('src/components/simulacoes/AssinaturaDialog.tsx');
  const api = ler('src/lib/assinaturaApi.ts');

  it('a linha não tem mais os botões grandes: só o botão pequeno de ações', () => {
    expect(registros).not.toContain('acaoPrincipal');
    expect(registros).not.toContain('principal.rotulo');
    expect(registros).toContain('<MoreHorizontal');
    expect(registros).toMatch(/title="Ações"/);
  });

  it('o menu põe a ação em destaque primeiro', () => {
    expect(acoes).toContain('destaque?: boolean');
    expect(acoes).toMatch(/lista\.filter\(\(a\) => a\.destaque\), \.\.\.lista\.filter\(\(a\) => !a\.destaque\)/);
  });

  it('o menu oferece enviar, acompanhar e baixar o PDF assinado', () => {
    expect(registros).toContain("label: 'Enviar para assinatura'");
    expect(registros).toContain("label: 'Acompanhar assinatura'");
    expect(registros).toContain("label: 'Baixar PDF assinado'");
  });

  it('o andamento aparece sob o status, só depois do envio e em simulação aprovada', () => {
    expect(registros).toMatch(/assinaturaDisponivel && status === 'aprovada' && assinaturas\[simulacao\.id\]/);
    expect(registros).toContain('<EtiquetaAssinatura');
  });

  it('há filtro de assinatura em Meus registros', () => {
    expect(registros).toContain('passaNoFiltroDeAssinatura(filtroAssinatura');
    expect(ler('src/components/simulacoes/FiltrosRegistrosCampos.tsx')).toContain('ROTULO_FILTRO_ASSINATURA');
  });

  it('o Resumo tem o cartão de assinatura só com a simulação aprovada e salva', () => {
    expect(resumo).toMatch(/assinaturaDisponivel && statusSalvo === 'aprovada' && savedSimulationId/);
    expect(resumo).toContain('gerarPdfIntencaoBase64(dadosDoPdf())');
    expect(ler('src/components/wizard/ProposalWizard.tsx')).toContain('statusSalvo={statusSalvo}');
  });

  it('o diálogo usa o e-mail do cadastro (sem campo de edição) e bloqueia quem não tem e-mail', () => {
    expect(dialogo).toContain('problemasDoEnvio(clientes)');
    expect(dialogo).toMatch(/disabled=\{!!ocupado \|\| problemas\.length > 0\}/);
    expect(dialogo).not.toMatch(/<input|<Input/);
  });

  it('o diálogo atualiza o status ao abrir com o envio em andamento', () => {
    expect(dialogo).toMatch(/if \(aberto && emAndamento\) void atualizar\(true\)/);
  });

  it('a assinatura só aparece em desenvolvimento (nada vai para produção)', () => {
    expect(api).toContain('import.meta.env.DEV');
    expect(registros).toMatch(/assinaturaDisponivel/);
  });
});
