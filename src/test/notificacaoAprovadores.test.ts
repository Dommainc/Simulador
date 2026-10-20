import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  escaparHtml, montarAssuntoAprovacao, montarCorpoAprovacao,
} from '../../supabase/functions/_shared/emailAprovacao';

const ler = (p: string) => readFileSync(join(process.cwd(), p), 'utf-8');

const dados = {
  corretorNome: 'Ana Corretora',
  clienteNome: 'João <script>',
  empreendimento: 'Residencial Teste',
  unidade: 'Torre A · 101',
  valorVenda: 250000,
  rendaFamiliar: 7000,
  enviadoEm: new Date('2026-10-21T15:00:00Z'),
};

describe('texto do e-mail de aprovação', () => {
  it('assunto diferencia envio de reenvio', () => {
    expect(montarAssuntoAprovacao('Maria', false)).toBe('Simulação para aprovação: Maria');
    expect(montarAssuntoAprovacao('Maria', true)).toBe('Reenvio para aprovação: Maria');
  });

  it('corpo traz resumo, valores em real e o link para Aprovações', () => {
    const html = montarCorpoAprovacao(dados, 'https://x.test/dashboard/aprovacoes', false);
    expect(html).toContain('Ana Corretora');
    expect(html).toContain('Residencial Teste');
    expect(html).toContain('Torre A · 101');
    expect(html).toContain('R$');
    expect(html).toContain('250.000');
    expect(html).toContain('href="https://x.test/dashboard/aprovacoes"');
    expect(html).toContain('Uma nova simulação foi enviada para aprovação.');
  });

  it('reenvio muda a abertura do texto', () => {
    const html = montarCorpoAprovacao(dados, 'https://x.test', true);
    expect(html).toContain('voltou para aprovação depois de ser corrigida');
  });

  it('escapa HTML vindo do nome do cliente (sem injeção)', () => {
    const html = montarCorpoAprovacao(dados, 'https://x.test', false);
    expect(html).not.toContain('<script>');
    expect(html).toContain('João &lt;script&gt;');
  });

  it('valores ausentes viram traço, não "null"', () => {
    const html = montarCorpoAprovacao({ ...dados, empreendimento: null, unidade: null, valorVenda: null, rendaFamiliar: 0 }, 'https://x.test', false);
    expect(html).not.toContain('null');
    expect(html).not.toContain('undefined');
  });

  it('escaparHtml cobre os caracteres perigosos', () => {
    expect(escaparHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('migração notificacao_aprovadores', () => {
  const sql = ler('supabase/migrations/20261021_notificacao_aprovadores.sql');

  it('é uma transação com fotografia e conferência', () => {
    expect(sql).toMatch(/^BEGIN;/m);
    expect(sql).toMatch(/^COMMIT;/m);
    expect(sql).toContain('CREATE TEMP TABLE _antes_notificacao');
    expect(sql).toContain("RAISE EXCEPTION 'Migração abortada");
  });

  it('a tabela tem RLS e não aceita escrita por usuário comum', () => {
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain("has_permission(auth.uid(), 'simulacoes.gerenciar_todas')");
    expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE)\s+ON public\.notificacoes_email/);
  });

  it('a seleção de aprovadores segue a tela de Aprovações, sem "gerenciar todas"', () => {
    expect(sql).toContain("pp.permissao = 'simulacoes.aprovar'");
    expect(sql).toContain('p.is_aprovador = TRUE');
    expect(sql).toContain('COALESCE(p.is_blocked, FALSE) = FALSE');
    expect(sql).toContain('p.user_id IS DISTINCT FROM p_autor');
    expect(sql).not.toContain("'simulacoes.gerenciar_todas'),");
  });

  it('a lista de e-mails não pode ser chamada por RPC', () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.aprovadores_da_simulacao\(UUID\) FROM PUBLIC, anon, authenticated/);
  });

  it('o gatilho nunca bloqueia o salvamento', () => {
    expect(sql).toContain('EXCEPTION WHEN OTHERS THEN');
    expect(sql).toContain("WHEN (NEW.status = 'aguardando_aprovacao')");
  });

  it('o envio pode ser pausado por configuração, sem apagar os avisos', () => {
    expect(sql).toContain("current_setting('app.notificacoes_pausadas', TRUE)");
  });

  it('o segredo não está escrito na migração', () => {
    expect(sql).not.toMatch(/[0-9a-f]{40,}/);
    expect(sql).toContain("name = 'notificacao_aprovadores_secret'");
  });
});

describe('função notificar-aprovadores', () => {
  const fn = ler('supabase/functions/notificar-aprovadores/index.ts');

  it('recusa tudo sem segredo configurado (fecha em vez de abrir)', () => {
    expect(fn).toMatch(/if \(!segredo \|\| recebido !== segredo\)/);
    expect(fn).toContain('return json({ error: "Unauthorized" }, 401);');
  });

  it('só envia avisos pendentes da simulação informada', () => {
    expect(fn).toContain(".eq(\"status\", \"pendente\")");
    expect(fn).toContain('.eq("simulacao_id", simulacaoId)');
  });

  it('marca cada aviso como enviado ou falhou', () => {
    expect(fn).toContain('status: "enviado"');
    expect(fn).toContain('status: "falhou"');
  });

  it('não contém segredo escrito no código', () => {
    expect(fn).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
    expect(fn).not.toMatch(/client_secret\s*[:=]\s*["'][^"']{8,}/);
  });
});

describe('módulo de envio compartilhado', () => {
  it('admin-users usa o módulo e não tem mais o próprio envio', () => {
    const admin = ler('supabase/functions/admin-users/index.ts');
    expect(admin).toContain('import { enviarEmail } from "../_shared/graph.ts"');
    expect(admin).not.toContain('async function obterTokenGraph');
    expect(admin).not.toContain('async function enviarEmail');
  });

  it('o módulo compartilhado mantém as credenciais só em variáveis de ambiente', () => {
    const graph = ler('supabase/functions/_shared/graph.ts');
    expect(graph).toContain('Deno.env.get("AZURE_CLIENT_SECRET")');
    expect(graph).not.toMatch(/client_secret\s*[:=]\s*["'][^"']{8,}/);
  });
});

describe('migração notificacao_config (interruptores)', () => {
  const sql = ler('supabase/migrations/20261022_notificacao_config.sql');

  it('os interruptores ficam em tabela com RLS, sem escrita por usuário', () => {
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.notificacoes_config');
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE)\s+ON public\.notificacoes_config/);
  });

  it('modo de teste restringe os destinatários por e-mail, sem diferenciar maiúsculas', () => {
    expect(sql).toContain("c.chave = 'somente_email'");
    expect(sql).toContain('lower(p.email) = ANY');
  });

  it('a pausa é lida da tabela (vale na hora) e ainda da sessão (testes do banco)', () => {
    expect(sql).toContain("c.chave = 'pausado'");
    expect(sql).toContain("current_setting('app.notificacoes_pausadas', TRUE)");
  });

  it('mantém a lista de aprovadores fechada para RPC e o gatilho sem bloquear o salvamento', () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.aprovadores_da_simulacao\(UUID\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toContain('EXCEPTION WHEN OTHERS THEN');
  });

  it('não escreve e-mails de pessoas nem segredos na migração', () => {
    expect(sql).not.toMatch(/@dommainc/);
    expect(sql).not.toMatch(/[0-9a-f]{40,}/);
  });
});

describe('aviso por usuário (migração 20261023 e painel de Usuários)', () => {
  const sql = ler('supabase/migrations/20261023_aviso_por_usuario.sql');
  const painel = ler('src/pages/admin/AdminUsuarios.tsx');

  it('a coluna nasce ligada: quem já aprova continua recebendo', () => {
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS recebe_aviso_aprovacao BOOLEAN NOT NULL DEFAULT TRUE');
    expect(sql).toContain('destinatários mudaram');
  });

  it('a opção só restringe: continua exigindo poder aprovar', () => {
    expect(sql).toContain('p.recebe_aviso_aprovacao = TRUE');
    expect(sql).toContain("pp.permissao = 'simulacoes.aprovar'");
    expect(sql).toContain('p.is_aprovador = TRUE');
  });

  it('só quem gerencia usuários altera a coluna (entra na guarda de colunas de acesso)', () => {
    const guarda = sql.slice(sql.indexOf('FUNCTION public.protege_colunas_de_acesso()'), sql.indexOf('-- 3. Quem recebe'));
    expect(guarda).toContain('NEW.recebe_aviso_aprovacao IS DISTINCT FROM OLD.recebe_aviso_aprovacao');
    expect(guarda).toContain("has_permission(auth.uid(), 'usuarios.gerenciar')");
    // as colunas que já eram protegidas continuam sendo
    for (const coluna of ['email', 'is_blocked', 'is_aprovador', 'cvcrm_corretor_id', 'cvcrm_idtime', 'cvcrm_time_nome']) {
      expect(guarda).toContain(`NEW.${coluna}`);
    }
  });

  it('a lista de e-mails segue fechada para RPC', () => {
    expect(sql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.aprovadores_da_simulacao\(UUID\) FROM PUBLIC, anon, authenticated/);
  });

  it('o painel mostra a opção só para quem pode aprovar e confere linhas alteradas', () => {
    expect(painel).toContain('recebe_aviso_aprovacao');
    expect(painel).toContain("permissoes.has('simulacoes.aprovar')");
    expect(painel).toContain('podeAprovarConta(user)');
    expect(painel).toContain('Aviso por e-mail');
    const inicio = painel.indexOf('async function toggleAviso');
    const toggle = painel.slice(inicio, painel.indexOf('setSalvandoAviso(null);', inicio));
    expect(toggle).toContain('atualizados.length === 0');
  });

  it('os tipos do banco conhecem a coluna', () => {
    const tipos = ler('src/integrations/supabase/types.ts');
    expect((tipos.match(/recebe_aviso_aprovacao/g) ?? []).length).toBe(3);
  });
});

