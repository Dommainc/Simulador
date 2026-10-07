import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Depois de enviada para aprovação, a simulação não pode mais ser alterada.
 * Antes o banco só travava o conteúdo depois da APROVAÇÃO: enquanto aguardava, o
 * dono ainda salvava mudanças e quem aprovava decidia sobre algo que podia mudar.
 *
 * O banco roda fora do alcance do vitest; como nos outros testes de migration, a
 * estrutura é conferida lendo o SQL. O comportamento real foi conferido no banco
 * com usuários simulados ao aplicar a migration.
 */

const ler = (caminho: string) => readFileSync(join(process.cwd(), caminho), 'utf-8');
const sql = ler('supabase/migrations/20261008_trava_edicao_apos_envio.sql');
const [gatilho] = sql.split('FUNCTION public.checa_transicao_status_simulacao()')[1].split('$$;');

describe('migration da trava após o envio', () => {
  it('é atômica e confere que nenhuma simulação nem concessão mudou', () => {
    expect(sql).toMatch(/^BEGIN;$/m);
    expect(sql).toMatch(/^COMMIT;$/m);
    expect(sql).toContain('CREATE TEMP TABLE _antes_trava_envio');
    expect(sql).toContain('CREATE TEMP TABLE _antes_trava_envio_perm');
    expect(sql).toContain("RAISE EXCEPTION 'Migração abortada");
  });

  it('o conteúdo fica travado enquanto aguarda e depois de aprovada', () => {
    expect(gatilho).toContain("OLD.status IN ('aprovada', 'aguardando_aprovacao') AND NOT pode_editar_aprovada");
    for (const coluna of ['dados_completos', 'cliente_nome', 'empreendimento', 'valor_venda', 'pro_soluto_final', 'user_id']) {
      expect(gatilho).toContain(`NEW.${coluna}`);
    }
  });

  it('a trava vem antes do retorno antecipado "nada de status mudou"', () => {
    expect(gatilho.indexOf('OLD.status IN')).toBeLessThan(gatilho.indexOf('NEW.status IS NOT DISTINCT FROM OLD.status'));
  });

  it('não dá para desfazer o envio para editar', () => {
    expect(gatilho).toContain("OLD.status = 'aguardando_aprovacao' AND NEW.status = 'rascunho' AND NOT pode_editar_aprovada");
  });

  it('rejeitada continua editável: é o caminho de volta para corrigir e reenviar', () => {
    expect(gatilho).not.toMatch(/OLD\.status[^\n]*'rejeitada'/);
  });

  it('as regras de decisão e a trava da aprovada continuam como estavam', () => {
    expect(gatilho).toContain("Apenas quem tem permissão de aprovar pode aprovar ou rejeitar uma simulação.");
    expect(gatilho).toContain("O registro de quem aprovou não pode ser preenchido pelo autor da simulação.");
    expect(gatilho).toContain("Simulação aprovada não pode voltar ao rascunho por quem a criou.");
  });

  it('só muda o texto da permissão; quem a tem não muda', () => {
    expect(sql).toMatch(/UPDATE public\.permissoes SET[\s\S]*WHERE chave = 'simulacoes\.editar_aprovada'/);
    expect(sql).not.toMatch(/INSERT INTO public\.perfil_permissoes/);
    expect(sql).not.toMatch(/DELETE FROM public\.perfil_permissoes/);
  });
});

describe('tela: simulação enviada fica somente leitura', () => {
  const wizard = ler('src/components/wizard/ProposalWizard.tsx');
  const resumo = ler('src/components/wizard/steps/SummaryStep.tsx');

  it('o wizard trava quando está aguardando aprovação, não só quando aprovada', () => {
    expect(wizard).toContain("(statusSalvo === 'aprovada' || statusSalvo === 'aguardando_aprovacao') && !can('simulacoes.editar_aprovada')");
  });

  it('o envio avisa o wizard, que trava na hora (sem esperar reabrir a simulação)', () => {
    expect(resumo).toContain('onEnviada?.();');
    expect(wizard).toContain("onEnviada={() => setStatusSalvo('aguardando_aprovacao')}");
  });

  it('o Resumo recusa salvar quando somente leitura', () => {
    expect(resumo).toMatch(/if \(somenteLeitura\) \{[\s\S]{0,400}return;/);
  });
});
