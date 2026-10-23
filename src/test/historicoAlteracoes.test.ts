import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * O histórico também registra alterações feitas depois de salvar a simulação.
 * Confere a estrutura: o novo evento, o gatilho de conteúdo, e o botão só para
 * quem pode ver o histórico. O comportamento foi testado no banco com usuários
 * simulados ao aplicar a migration.
 */

const ler = (caminho: string) => readFileSync(join(process.cwd(), caminho), 'utf-8');
const sql = ler('supabase/migrations/20261013_historico_alteracoes.sql');
const resumo = ler('src/components/wizard/steps/SummaryStep.tsx');
const dialog = ler('src/components/simulacoes/HistoricoAprovacaoDialog.tsx');

describe('histórico de alterações', () => {
  it('a migration é atômica e confere que simulacoes não mudou', () => {
    expect(sql).toMatch(/^BEGIN;$/m);
    expect(sql).toMatch(/^COMMIT;$/m);
    expect(sql).toContain('CREATE TEMP TABLE _antes_historico_alteracoes');
    expect(sql).toContain("RAISE EXCEPTION 'Migração abortada");
  });

  it('acrescenta o evento "editada" ao histórico', () => {
    expect(sql).toContain("CHECK (evento IN ('enviada', 'aprovada', 'rejeitada', 'voltou_a_rascunho', 'editada'))");
  });

  it('registra alterações de conteúdo com o nome de quem alterou e os campos', () => {
    expect(sql).toContain("'editada'");
    expect(sql).toContain("'Campos alterados: ' || array_to_string(v_campos, ', ')");
    expect(sql).toContain('v_campos := array_append(v_campos');
    expect(sql).not.toMatch(/v_campos := v_campos \|\|/);
  });

  it('o gatilho só dispara quando o conteúdo muda, não o status', () => {
    expect(sql).toContain('AFTER UPDATE ON public.simulacoes');
    expect(sql).toContain('OLD.dados_completos IS DISTINCT FROM NEW.dados_completos');
    expect(sql).not.toContain('OLD.status IS DISTINCT FROM NEW.status');
  });

  it('o diálogo mostra o evento "editada" com os campos alterados', () => {
    expect(dialog).toContain("editada: { rotulo: 'Alterada após salvar'");
    // Sem o detalhe "de → para" (sem permissão ou alteração antiga), mostra a lista de campos.
    expect(dialog).toContain("{editada ? e.motivo : `Motivo: ${e.motivo}`}");
  });

  it('o botão Histórico aparece no Resumo só para quem tem a permissão e com simulação salva', () => {
    expect(resumo).toContain("savedSimulationId && can('simulacoes.ver_historico') && (");
    expect(resumo).toContain('<HistoricoAprovacaoDialog');
    expect(resumo).toContain('setHistoricoAberto(true)');
  });
});
