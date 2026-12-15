import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Histórico de aprovações: registro permanente, somente de inclusão, de cada
 * mudança de status da simulação. Antes só existia a decisão atual — cada
 * transição apagava a anterior, e quem rejeitou nunca era gravado.
 *
 * O banco roda fora do alcance do vitest; como em permissoes.test.ts, o teste lê
 * a migration e confere a estrutura. O comportamento real foi conferido no banco
 * com usuários simulados ao aplicar a migration.
 */

const ler = (caminho: string) => readFileSync(join(process.cwd(), caminho), 'utf-8');
const sql = ler('supabase/migrations/20261006_historico_aprovacoes.sql');
const sqlPermissao = ler('supabase/migrations/20261007_permissao_ver_historico.sql');

function blocos(texto: string, inicio: string, fim: string): string[] {
  return texto.split(inicio).slice(1).map((b) => b.slice(0, b.indexOf(fim)));
}

describe('migration do histórico de aprovações', () => {
  it('é atômica e confere importação e integridade de simulacoes', () => {
    expect(sql).toMatch(/^BEGIN;$/m);
    expect(sql).toMatch(/^COMMIT;$/m);
    expect(sql).toContain('CREATE TEMP TABLE _antes_historico');
    expect(sql).toContain("RAISE EXCEPTION 'Migração abortada");
  });

  it('não altera simulacoes nem o gatilho de transição existente', () => {
    expect(sql).not.toMatch(/ALTER TABLE public\.simulacoes/);
    expect(sql).not.toMatch(/UPDATE public\.simulacoes/);
    expect(sql).not.toContain('checa_transicao_status_simulacao');
    expect(sql).not.toMatch(/CREATE POLICY "simulacoes_/);
  });

  it('registra os quatro eventos e só eles', () => {
    expect(sql).toContain("CHECK (evento IN ('enviada', 'aprovada', 'rejeitada', 'voltou_a_rascunho'))");
    const [fn] = blocos(sql, 'FUNCTION public.registra_historico_simulacao()', '$$;');
    for (const [status, evento] of [
      ['aguardando_aprovacao', 'enviada'],
      ['aprovada', 'aprovada'],
      ['rejeitada', 'rejeitada'],
      ['rascunho', 'voltou_a_rascunho'],
    ]) {
      expect(fn).toContain(`WHEN '${status}'`);
      expect(fn).toContain(`THEN '${evento}'`);
    }
  });

  it('o gatilho só dispara quando o status muda e não engole erros', () => {
    expect(sql).toContain('AFTER UPDATE ON public.simulacoes');
    expect(sql).toContain('WHEN (OLD.status IS DISTINCT FROM NEW.status)');
    const [fn] = blocos(sql, 'FUNCTION public.registra_historico_simulacao()', '$$;');
    expect(fn).toContain('SECURITY DEFINER');
    expect(fn).not.toMatch(/EXCEPTION\s+WHEN/);
  });

  it('grava o nome de quem agiu junto do evento (o corretor só lê o próprio perfil)', () => {
    const [fn] = blocos(sql, 'FUNCTION public.registra_historico_simulacao()', '$$;');
    expect(fn).toContain('usuario_nome');
    expect(fn).toContain('public.profiles');
    expect(fn).toContain("'Sistema'");
  });

  it('o histórico sobrevive à exclusão da simulação (sem FK nem cascata)', () => {
    const [tabela] = blocos(sql, 'CREATE TABLE public.simulacao_historico', ');');
    expect(tabela).not.toMatch(/REFERENCES/i);
    expect(sql).not.toMatch(/ON DELETE CASCADE/i);
  });

  it('ninguém escreve pelo app: sem policy de escrita e privilégios revogados', () => {
    expect(sql).toContain('REVOKE ALL ON public.simulacao_historico FROM anon, authenticated');
    expect(sql).toContain('GRANT SELECT ON public.simulacao_historico TO authenticated');
    const policies = blocos(sql, 'CREATE POLICY', ';');
    expect(policies).toHaveLength(1);
    expect(policies[0]).toContain('FOR SELECT');
  });

  it('a leitura exige a permissão simulacoes.ver_historico, além de enxergar a simulação', () => {
    const [policy] = blocos(sqlPermissao, 'CREATE POLICY "simulacao_historico_leitura"', ';');
    expect(policy).toContain("has_permission(auth.uid(), 'simulacoes.ver_historico')");
    expect(policy.indexOf("'simulacoes.ver_historico'")).toBeLessThan(policy.indexOf('FROM public.simulacoes s'));
    expect(policy).toContain('AND (');
  });

  it('o perfil Corretor nunca recebe a permissão e só perfis que já aprovam/gerenciam a recebem', () => {
    const [concessao] = blocos(sqlPermissao, 'INSERT INTO public.perfil_permissoes', ';');
    expect(concessao).toContain('pa.permissoes_fixas = FALSE');
    expect(concessao).toContain("'simulacoes.aprovar', 'simulacoes.gerenciar_todas'");
    expect(sqlPermissao).toContain("RAISE EXCEPTION 'Migração abortada: o perfil Corretor recebeu");
    expect(sqlPermissao).toMatch(/^BEGIN;$/m);
    expect(sqlPermissao).toMatch(/^COMMIT;$/m);
  });

  it('a tabela é imutável, até para a chave de serviço', () => {
    expect(sql).toContain('BEFORE UPDATE OR DELETE ON public.simulacao_historico');
    const [fn] = blocos(sql, 'FUNCTION public.impede_alterar_historico_simulacao()', '$$;');
    expect(fn).toContain('RAISE EXCEPTION');
  });

  it('importa só aprovações com autor e data verdadeiros', () => {
    const [importacao] = blocos(sql, 'INSERT INTO public.simulacao_historico', ';');
    expect(importacao).toContain("'aprovada'");
    expect(importacao).toContain('s.aprovado_por IS NOT NULL');
    expect(importacao).toContain('s.aprovado_em IS NOT NULL');
    expect(importacao).toContain('NOT EXISTS');
  });
});

describe('tela do histórico de aprovação', () => {
  const dialog = ler('src/components/simulacoes/HistoricoAprovacaoDialog.tsx');
  const meus = ler('src/pages/MeusRegistros.tsx');
  const admin = ler('src/pages/admin/AdminSimulacoes.tsx');

  it('lê a tabela do histórico da simulação, do evento mais novo para o mais antigo', () => {
    expect(dialog).toContain(".from('simulacao_historico')");
    expect(dialog).toContain(".eq('simulacao_id', simulacaoId)");
    expect(dialog).toContain("order('criado_em', { ascending: false })");
  });

  it('cobre os quatro eventos, o motivo e o estado vazio', () => {
    for (const evento of ['enviada', 'aprovada', 'rejeitada', 'voltou_a_rascunho']) {
      expect(dialog).toContain(evento);
    }
    expect(dialog).toContain('Motivo:');
    expect(dialog).toContain('Nenhum registro de aprovação para esta simulação.');
  });

  it('o botão está em Meus Registros e no painel Simulações', () => {
    for (const tela of [meus, admin]) {
      expect(tela).toContain('HistoricoAprovacaoDialog');
      expect(tela).toContain("label: 'Histórico da simulação'");
      expect(tela).toContain('setHistoricoTarget');
    }
  });

  it('o botão e a janela só existem para quem tem a permissão', () => {
    for (const tela of [meus, admin]) {
      expect(tela).toContain("can('simulacoes.ver_historico') && (");
      expect(tela.split("can('simulacoes.ver_historico')").length - 1).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('coluna "Enviado por" na tela de Aprovações', () => {
  const aprovacoes = ler('src/pages/Aprovacoes.tsx');

  it('mostra quem enviou na fila e no detalhe, com "—" quando não há nome', () => {
    // No redesign a fila é uma lista de cartões (sem tabela): quem enviou aparece em
    // cada cartão ("por …") e no detalhe da simulação em destaque ("enviada por …").
    expect(aprovacoes).toContain("por {remetentes[sim.id] || '—'}");
    expect(aprovacoes).toContain('enviada por');
    expect(aprovacoes).toContain("remetentes[sim.id] || '—'");
  });

  it('usa o autor do evento "enviada" e, sem ele, o dono da simulação', () => {
    expect(aprovacoes).toContain(".eq('evento', 'enviada')");
    expect(aprovacoes).toContain(".from('profiles').select('user_id, full_name')");
    expect(aprovacoes).toContain('doHistorico.get(s.id) ?? nomeDoDono.get(s.user_id)');
  });

  it('falha ao buscar nomes não derruba a lista de aprovação', () => {
    const [carregar] = aprovacoes.split('const carregarRemetentes')[1].split('const fetchSimulacoes');
    expect(carregar).toMatch(/catch\s*\{/);
  });
});
