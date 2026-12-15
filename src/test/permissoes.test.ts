import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  TODAS_PERMISSOES,
  PERMISSOES_SENSIVEIS,
  PERMISSOES_DO_PAINEL,
  escopoDeSimulacoes,
  podeAcessarPainel,
  podeVerMapa,
  permissoesJaIncluidas,
  type Permissao,
} from '../lib/permissoes';

/**
 * O catálogo de permissões existe em dois lugares — tabela `permissoes` (via
 * migrations) e `src/lib/permissoes.ts` — e os dois precisam casar. Uma chave só
 * no banco é um checkbox que não liga nada; uma só no código é um `can()` que
 * nunca é verdadeiro.
 */

const migration = (arquivo: string) =>
  readFileSync(join(process.cwd(), 'supabase/migrations', arquivo), 'utf-8');

const etapa1 = migration('20260910_perfis_de_acesso.sql');
const etapa2 = migration('20260910d_perfis_etapa2.sql');
const etapa3 = migration('20260910e_perfis_granulares.sql');
const etapa4 = migration('20260910f_permissoes_redundantes.sql');
const etapa5 = migration('20260910g_gerentes_e_edicao_corretor.sql');
const etapa6 = migration('20260910h_gerente_por_permissao.sql');
const etapa7 = migration('20260915_simplifica_permissoes_sincronizacao.sql');
const etapa8 = migration('20260923_edicao_simulacao_aprovada.sql');
const etapa9 = migration('20261007_permissao_ver_historico.sql');
const etapa10 = migration('20261023c_historico_detalhado.sql');
const etapa11 = migration('20261027201745_cancelar_simulacao_aprovada.sql');
const etapa12 = migration('20261126_reservas_cv_permissoes.sql');
const etapa13 = migration('20261127_conferencia_cv.sql');
const etapa14 = migration('20261201_comissoes_permissoes.sql');
const moduloComissoes = migration('20261201b_comissoes_modulo.sql');
const etapa15 = migration('20261201c_conferencia_cv_pedidos.sql');
const etapa16 = migration('20261201d_conferencia_cv_config.sql');

function chavesDoCatalogo(sql: string): string[] {
  const chaves: string[] = [];
  for (const bloco of sql.split('INSERT INTO public.permissoes ').slice(1)) {
    const valores = bloco.slice(0, bloco.indexOf('ON CONFLICT'));
    for (const m of valores.matchAll(/\(\s*'([a-z_]+\.[a-z_]+)'\s*,/g)) chaves.push(m[1]);
  }
  return chaves;
}

// Uma migration pode remover chave do catálogo (ver etapa 7) — não só somar.
function chavesRemovidasDoCatalogo(sql: string): string[] {
  const chaves: string[] = [];
  for (const bloco of sql.split('DELETE FROM public.permissoes').slice(1)) {
    const trecho = bloco.slice(0, bloco.indexOf(';'));
    for (const m of trecho.matchAll(/'([a-z_]+\.[a-z_]+)'/g)) chaves.push(m[1]);
  }
  return chaves;
}

function blocos(sql: string, inicio: string, fim: string): string[] {
  return sql.split(inicio).slice(1).map((b) => b.slice(0, b.indexOf(fim)));
}

const pode = (...concedidas: Permissao[]) => (p: Permissao) => concedidas.includes(p);

describe('catálogo de permissões', () => {
  it('o código e as migrations têm exatamente as mesmas chaves', () => {
    const adicionadas = new Set([
      ...chavesDoCatalogo(etapa1), ...chavesDoCatalogo(etapa2), ...chavesDoCatalogo(etapa3), ...chavesDoCatalogo(etapa5), ...chavesDoCatalogo(etapa8), ...chavesDoCatalogo(etapa9),
      ...chavesDoCatalogo(etapa10),
      ...chavesDoCatalogo(etapa11),
      ...chavesDoCatalogo(etapa12),
      ...chavesDoCatalogo(etapa13),
      ...chavesDoCatalogo(etapa14),
      ...chavesDoCatalogo(etapa15),
      ...chavesDoCatalogo(etapa16),
    ]);
    const removidas = new Set(chavesRemovidasDoCatalogo(etapa7));
    const doBanco = [...adicionadas].filter((c) => !removidas.has(c)).sort();
    expect([...TODAS_PERMISSOES].sort()).toEqual(doBanco);
  });

  it('sensíveis e permissões do painel são chaves do catálogo', () => {
    for (const p of [...PERMISSOES_SENSIVEIS, ...PERMISSOES_DO_PAINEL]) {
      expect(TODAS_PERMISSOES).toContain(p);
    }
  });
});

describe('escopo de simulações', () => {
  it('segue a precedência do RLS', () => {
    expect(escopoDeSimulacoes(pode('simulacoes.gerenciar_todas'))).toBe('todas');
    expect(escopoDeSimulacoes(pode('simulacoes.ver_todas', 'simulacoes.ver_do_time'))).toBe('todas');
    expect(escopoDeSimulacoes(pode('simulacoes.ver_do_time'))).toBe('time');
    expect(escopoDeSimulacoes(pode('mapa.ver'))).toBe('proprias');
  });
});

describe('ver o mapa', () => {
  it('abre com a permissão de piso ou com qualquer permissão que só faz sentido a partir da tela', () => {
    expect(podeVerMapa(pode('mapa.ver'))).toBe(true);
    expect(podeVerMapa(pode('mapa.gerenciar'))).toBe(true);
    expect(podeVerMapa(pode('mapa.editar_valores'))).toBe(true);
    expect(podeVerMapa(pode('mapa.exportar_pdf'))).toBe(true);
    expect(podeVerMapa(pode('cca.gerenciar'))).toBe(false);
  });
});

describe('permissões já incluídas por outra do mesmo perfil', () => {
  it('editar/decidir qualquer simulação já inclui ver todas e ver do time', () => {
    const incluidas = permissoesJaIncluidas(new Set<Permissao>(['simulacoes.gerenciar_todas']));
    expect(incluidas.get('simulacoes.ver_todas')).toBe('simulacoes.gerenciar_todas');
    expect(incluidas.get('simulacoes.ver_do_time')).toBe('simulacoes.gerenciar_todas');
  });

  it('não marca nada como incluído quando não há sobreposição', () => {
    const incluidas = permissoesJaIncluidas(new Set<Permissao>(['cca.gerenciar', 'times.ver']));
    expect(incluidas.size).toBe(0);
  });

  it('gerenciar/editar/exportar o mapa já incluem ver o mapa', () => {
    for (const ampla of ['mapa.gerenciar', 'mapa.editar_valores', 'mapa.exportar_pdf'] as const) {
      expect(permissoesJaIncluidas(new Set<Permissao>([ampla])).get('mapa.ver')).toBe(ampla);
    }
  });
});

describe('acesso ao painel administrativo', () => {
  it('não abre só com times.ver, que é a permissão do Meu Time', () => {
    expect(podeAcessarPainel(pode('times.ver', 'simulacoes.ver_do_time'))).toBe(false);
  });

  it('abre com qualquer permissão de aba', () => {
    expect(podeAcessarPainel(pode('cca.gerenciar'))).toBe(true);
  });
});

describe('migration da etapa 2', () => {
  it('é atômica e aborta se papel e permissão divergirem', () => {
    expect(etapa2).toMatch(/^BEGIN;$/m);
    expect(etapa2).toMatch(/^COMMIT;$/m);
    expect(etapa2).toContain("RAISE EXCEPTION 'Etapa 2 abortada");
  });

  it('nenhuma policy recriada decide por papel', () => {
    const policies = blocos(etapa2, 'CREATE POLICY', ';');
    expect(policies.length).toBeGreaterThan(15);
    for (const policy of policies) {
      expect(policy).not.toContain('has_role');
      expect(policy).not.toContain('is_aprovador');
    }
  });

  it('a decisão de aprovar também deixa de perguntar papel', () => {
    const [trigger] = blocos(etapa2, 'FUNCTION public.checa_transicao_status_simulacao()', '$$;');
    expect(trigger).toContain("has_permission(auth.uid(), 'simulacoes.aprovar')");
    expect(trigger).not.toContain('has_role');
    expect(trigger).not.toContain('is_aprovador');
  });

  it('não mexe nas permissões do perfil Corretor', () => {
    for (const insercao of blocos(etapa2, 'INSERT INTO public.perfil_permissoes', ';')) {
      expect(insercao).not.toContain("'Corretor'");
    }
  });

  it('não devolve ao gerente a edição de valores', () => {
    for (const insercao of blocos(etapa2, 'INSERT INTO public.perfil_permissoes', ';')) {
      expect(insercao).not.toContain('mapa.editar_valores');
    }
  });

  it('ninguém altera o próprio time, vínculo com o CVCRM, e-mail ou bloqueio', () => {
    const [trigger] = blocos(etapa2, 'FUNCTION public.protege_colunas_de_acesso()', '$$;');
    for (const coluna of ['email', 'is_blocked', 'is_aprovador', 'cvcrm_corretor_id', 'cvcrm_idtime']) {
      expect(trigger).toContain(`NEW.${coluna}`);
    }
    expect(trigger).toContain("has_permission(auth.uid(), 'usuarios.gerenciar')");
    expect(etapa2).toContain('BEFORE UPDATE ON public.profiles');
  });

  it('toda conta nova recebe um perfil', () => {
    const [trigger] = blocos(etapa2, 'FUNCTION public.handle_new_user()', '$$;');
    expect(trigger).toContain('INSERT INTO public.usuario_perfil');
  });
});

describe('migration da etapa 3', () => {
  it('é atômica e confere que quem aprovava continua aprovando', () => {
    expect(etapa3).toMatch(/^BEGIN;$/m);
    expect(etapa3).toMatch(/^COMMIT;$/m);
    expect(etapa3).toContain("RAISE EXCEPTION 'Etapa 3 abortada");
    expect(etapa3).toContain('CREATE TEMP TABLE _antes_aprovar');
  });

  it('aprovar passa a valer pela permissão do perfil OU pelo interruptor da pessoa', () => {
    const [fn] = blocos(etapa3, 'FUNCTION public.pode_aprovar(_user_id UUID)', '$$;');
    expect(fn).toContain("has_permission(_user_id, 'simulacoes.aprovar')");
    expect(fn).toContain('is_aprovador');

    const [trigger] = blocos(etapa3, 'FUNCTION public.checa_transicao_status_simulacao()', '$$;');
    expect(trigger).toContain('pode_aprovar(auth.uid())');
    expect(trigger).not.toContain("has_permission(auth.uid(), 'simulacoes.aprovar')");

    for (const policy of blocos(etapa3, 'CREATE POLICY "simulacoes_', ';')) {
      expect(policy).not.toContain("has_permission(auth.uid(), 'simulacoes.aprovar')");
    }
  });

  it('desfaz o perfil "Administrador e aprovador" sem apagar quem aprova', () => {
    expect(etapa3).toContain("DELETE FROM public.perfis_acesso WHERE nome = 'Administrador e aprovador'");
    // As pessoas são movidas ANTES do perfil ser apagado — a FK sem ON DELETE
    // bloquearia o DELETE se ainda houvesse alguém nele.
    expect(etapa3.indexOf('UPDATE public.usuario_perfil'))
      .toBeLessThan(etapa3.indexOf("DELETE FROM public.perfis_acesso WHERE nome = 'Administrador e aprovador'"));
  });

  it('decidir bloqueios da sincronização é permissão separada de executá-la', () => {
    expect(etapa3).toContain('CREATE POLICY "bloqueios_sugeridos_leitura"');
    expect(etapa3).toContain('CREATE POLICY "bloqueios_sugeridos_decidir"');
    const [decidir] = blocos(etapa3, 'CREATE POLICY "bloqueios_sugeridos_decidir"', ';');
    expect(decidir).toContain("has_permission(auth.uid(), 'sincronizacao.decidir_bloqueios')");
  });

  it('exportar PDF do mapa é permissão do Corretor', () => {
    expect(etapa3).toContain('DISABLE TRIGGER trg_impede_alterar_perfil_fixo');
    const concessao = etapa3.slice(
      etapa3.indexOf('DISABLE TRIGGER'),
      etapa3.indexOf('ENABLE TRIGGER trg_impede_alterar_perfil_fixo')
    );
    expect(concessao).toContain("'mapa.exportar_pdf'");
    expect(concessao).toContain("nome = 'Corretor'");
  });
});

describe('migration da etapa 4 — permissões redundantes', () => {
  it('é atômica e confere que ninguém muda de acesso', () => {
    expect(etapa4).toMatch(/^BEGIN;$/m);
    expect(etapa4).toMatch(/^COMMIT;$/m);
    expect(etapa4).toContain("RAISE EXCEPTION 'Correção abortada");
    expect(etapa4).toContain('CREATE TEMP TABLE _antes_redundancia');
  });

  it('tira do Administrador o que "editar e decidir qualquer simulação" já garante', () => {
    expect(etapa4).toContain("DELETE FROM public.perfil_permissoes");
    expect(etapa4).toContain("'simulacoes.ver_todas', 'simulacoes.ver_do_time'");
    expect(etapa4).toContain("nome = 'Administrador'");
  });

  it('decidir bloqueios também dá o direito de ler a fila, não só de decidir às cegas', () => {
    const [leitura] = blocos(etapa4, 'CREATE POLICY "bloqueios_sugeridos_leitura"', ';');
    expect(leitura).toContain("has_permission(auth.uid(), 'sincronizacao.executar')");
    expect(leitura).toContain("has_permission(auth.uid(), 'sincronizacao.decidir_bloqueios')");
  });
});

describe('migration da etapa 5 — vínculo de gerente e gerente automático', () => {
  it('gerente_do_meu_time() usa auth.uid() internamente e devolve só o nome', () => {
    const [fn] = blocos(etapa5, 'FUNCTION public.gerente_do_meu_time()', '$$;');
    expect(fn).toContain('SECURITY DEFINER');
    expect(fn).toContain('eu.user_id = auth.uid()');
    expect(fn).toContain('g.full_name');
    // Não seleciona nenhuma outra coluna do gerente (e-mail, telefone, etc.).
    expect(fn).not.toMatch(/g\.(email|phone|cvcrm_corretor_id)/);
    // Exclui a própria pessoa — nunca "gerente de si mesmo".
    expect(fn).toContain('g.user_id <> eu.user_id');
  });
});

describe('cv-crm-sync — ações de gerente exigem sincronizacao.executar', () => {
  const fn = readFileSync(
    join(process.cwd(), 'supabase/functions/cv-crm-sync/index.ts'), 'utf-8'
  );

  it('uma permissão só gate a função inteira, sem checagem por ação', () => {
    const ocorrencias = fn.match(/_permissao: "sincronizacao\.\w+"/g) ?? [];
    expect(ocorrencias.every((o) => o === '_permissao: "sincronizacao.executar"')).toBe(true);
  });

  it('as três ações escrevem com a chave de serviço (clienteAdmin), não com a sessão do chamador', () => {
    const bloco = fn.slice(fn.indexOf('if (acoesDeGerente.includes(action)) {'), fn.indexOf('switch ('));
    expect(bloco).toContain('const admin = clienteAdmin();');
    expect(bloco).toContain('await admin');
  });

  it('vincular-gerente não apaga o cvcrm_idtime da conta vinculada anteriormente', () => {
    const bloco = fn.slice(fn.indexOf('if (action === "vincular-gerente")'), fn.indexOf('if (action === "ignorar-gerente"'));
    // Só um UPDATE em profiles nesta ação, e é a conta ALVO (userIdAlvo), não
    // uma varredura por quem tinha o mesmo idtime antes.
    const updates = bloco.match(/\.from\("profiles"\)/g) ?? [];
    expect(updates.length).toBe(1);
    expect(bloco).toContain('.eq("user_id", userIdAlvo)');
  });
});

describe('admin-users — reset-password manda o e-mail de verdade, pela Microsoft', () => {
  // Achado em produção, em duas rodadas:
  // 1) admin.generateLink() só GERA o link, não envia e-mail nenhum, apesar
  //    do nome sugerir o contrário — o botão dizia "enviado" e nada chegava.
  // 2) resetPasswordForEmail() de fato envia, mas pelo serviço embutido do
  //    Supabase, que o próprio painel avisa não ser feito para produção
  //    (limite de taxa baixo — não dá conta de 370+ corretores). O envio
  //    passa a sair pela Microsoft Graph, com a conta de e-mail da empresa.
  const fn = readFileSync(
    join(process.cwd(), 'supabase/functions/admin-users/index.ts'), 'utf-8'
  );
  const [caso] = blocos(fn, 'case "reset-password": {', 'case "listar-acessos"');

  it('gera o link com generateLink() e manda pela Microsoft, não pelo Supabase', () => {
    expect(caso).toContain('supabaseAdmin.auth.admin.generateLink(');
    expect(caso).toContain('linkData?.properties?.action_link');
    expect(caso).toContain('await enviarEmail(');
    expect(caso).not.toContain('resetPasswordForEmail');
  });

  it('enviarEmail() autentica na Microsoft por client credentials e chama sendMail do Graph', () => {
    // O envio mora no módulo compartilhado (usado também por notificar-aprovadores);
    // admin-users só o importa.
    expect(fn).toContain('import { enviarEmail } from "../_shared/graph.ts"');
    const graph = readFileSync(join(process.cwd(), 'supabase/functions/_shared/graph.ts'), 'utf-8');
    expect(graph).toContain('grant_type: "client_credentials"');
    expect(graph).toContain('scope: "https://graph.microsoft.com/.default"');
    expect(graph).toMatch(/graph\.microsoft\.com\/v1\.0\/users\/\$\{encodeURIComponent\(remetente\)\}\/sendMail/);
    // As três credenciais da Microsoft vêm de variável de ambiente — nunca
    // hardcoded no código.
    for (const env of ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET', 'AZURE_SENDER_EMAIL']) {
      expect(graph).toContain(`Deno.env.get("${env}")`);
    }
  });

  it('o rótulo do e-mail (1º acesso x redefinição) segue last_sign_in_at, não é adivinhado', () => {
    expect(caso).toContain('userData.user.last_sign_in_at');
  });

  // Achado em produção: sem Origin na requisição, o redirectTo caía num
  // fallback que montava a URL a partir do endereço do Supabase — resquício
  // de quando o site era hospedado no Lovable, que não existe mais. Mandava
  // o link para uma página morta. Agora é uma URL fixa e correta, sem
  // depender do Origin de quem chamou a função (o link é clicado por OUTRA
  // pessoa, normalmente em outro dispositivo).
  it('redirectTo usa uma URL pública fixa, não o Origin da requisição nem o domínio do Supabase', () => {
    expect(caso).toContain('APP_PUBLIC_URL');
    expect(caso).not.toContain('req.headers.get("origin")');
    expect(caso).not.toContain('.lovable.app');
    expect(fn).toContain('const APP_PUBLIC_URL = Deno.env.get("APP_PUBLIC_URL")');
  });

  it('redirectTo não carrega query string — evita cair fora da lista de URLs permitidas do Supabase', () => {
    expect(caso).toContain('redirectTo: `${APP_PUBLIC_URL}/reset-password`');
  });

  it('lista os usuários paginando até esgotar (não só a primeira página)', () => {
    expect(fn).toContain('case "listar-acessos": {');
    expect(fn).toContain('auth.admin.listUsers');
    expect(fn).toMatch(/while\s*\(\s*true\s*\)/);
    expect(fn).toContain('pagina++');
  });
});

describe('admin-users — update-profile sincroniza e-mail de login e cadastro juntos', () => {
  const fn = readFileSync(
    join(process.cwd(), 'supabase/functions/admin-users/index.ts'), 'utf-8'
  );
  const [caso] = blocos(fn, 'case "update-profile": {', 'case "toggle-block"');

  it('atualiza auth.users.email antes de gravar profiles', () => {
    const iAuth = caso.indexOf('auth.admin.updateUserById');
    const iProfiles = caso.indexOf('.from("profiles")');
    expect(iAuth).toBeGreaterThan(-1);
    expect(iProfiles).toBeGreaterThan(-1);
    expect(iAuth).toBeLessThan(iProfiles);
  });

  it('relata separadamente quando o e-mail muda no Auth mas profiles falha', () => {
    expect(caso).toContain('O e-mail foi atualizado para login, mas os demais dados do cadastro não puderam ser salvos');
  });

  it('não entra na classificação "trocou de perfil" — usuarios.gerenciar continua sendo quem autoriza', () => {
    expect(fn).not.toMatch(/pediuPerfil[\s\S]{0,80}update-profile/);
  });
});

describe('migration da etapa 6 — gerente_do_meu_time() por permissão, não por nome', () => {
  // Achado em produção: o perfil "Gerente" foi renomeado para "Gerente House"
  // pela própria aba Perfis (a peça que existe para permitir isso), e a versão
  // anterior da função, que buscava pa.nome = 'Gerente', parou de achar
  // qualquer gerente. Esta migration substitui a identidade "é gerente" por
  // uma pergunta de permissão — a mesma que o resto do sistema já usa.
  it('não depende do nome de nenhum perfil', () => {
    const [fn] = blocos(etapa6, 'FUNCTION public.gerente_do_meu_time()', '$$;');
    expect(fn).not.toContain('perfis_acesso');
    expect(fn).not.toContain('usuario_perfil');
    expect(fn).not.toMatch(/nome\s*=\s*'/);
  });

  it('usa a mesma regra de "acompanha o time" que o resto do sistema (ver_do_time sem ver_todas/gerenciar_todas)', () => {
    const [fn] = blocos(etapa6, 'FUNCTION public.gerente_do_meu_time()', '$$;');
    expect(fn).toContain("has_permission(g.user_id, 'simulacoes.ver_do_time')");
    expect(fn).toContain("NOT public.has_permission(g.user_id, 'simulacoes.ver_todas')");
    expect(fn).toContain("NOT public.has_permission(g.user_id, 'simulacoes.gerenciar_todas')");
  });

  it('continua sem parâmetro e sem selecionar colunas além do nome', () => {
    const [fn] = blocos(etapa6, 'FUNCTION public.gerente_do_meu_time()', '$$;');
    expect(fn).toContain('eu.user_id = auth.uid()');
    expect(fn).toContain('g.user_id <> eu.user_id');
    expect(fn).not.toMatch(/g\.(email|phone|cvcrm_corretor_id)/);
  });
});

describe('AdminUsuarios — sugestão de perfil ao criar usuário não depende de nome', () => {
  const fn = readFileSync(
    join(process.cwd(), 'src/pages/admin/AdminUsuarios.tsx'), 'utf-8'
  );

  it('escolhe pela forma de "acompanha o time", não por p.nome === \'Gerente\'', () => {
    expect(fn).not.toContain("p.nome === 'Gerente'");
    expect(fn).toContain("p.permissoes.has('simulacoes.ver_do_time')");
  });
});

describe('botão de 1º acesso x redefinir senha — Corretores e Usuários', () => {
  // Conta nova nasce com senha aleatória que ninguém conhece: pedir para
  // "resetar" uma senha que a pessoa nunca teve é confuso. O rótulo muda
  // conforme a pessoa já tenha entrado alguma vez (last_sign_in_at).
  for (const arquivo of ['src/pages/admin/AdminCorretores.tsx', 'src/pages/admin/AdminUsuarios.tsx']) {
    it(`${arquivo} busca listar-acessos e usa nuncaAcessou para rotular o botão`, () => {
      const fn = readFileSync(join(process.cwd(), arquivo), 'utf-8');
      expect(fn).toContain("action: 'listar-acessos'");
      expect(fn).toContain('nuncaAcessou');
      expect(fn).toContain("'Enviar 1º acesso'");
      expect(fn).toContain("'Redefinir senha'");
    });
  }
});

describe('migration da etapa 7 — simplifica permissões de sincronização', () => {
  // Achado em produção: fragmentar sincronizacao.executar em três permissões
  // (executar / decidir_bloqueios / vincular_gerentes) deixou a aba
  // Sincronização quase toda somente-leitura para qualquer conta fora dos 5
  // Administradores — ninguém teve as três de propósito, era só quem sempre
  // teve tudo. Sem ganho real de segurança (a decisão fica registrada por
  // quem a tomou), com confusão real. Volta a ser uma permissão só.
  it('é atômica e confere que ninguém que decidia perde sincronizacao.executar', () => {
    expect(etapa7).toMatch(/^BEGIN;$/m);
    expect(etapa7).toMatch(/^COMMIT;$/m);
    expect(etapa7).toContain("RAISE EXCEPTION 'Migração abortada");
    expect(etapa7).toContain('CREATE TEMP TABLE _antes_simplificacao');
  });

  it('remove as duas permissões do catálogo', () => {
    expect(etapa7).toContain("DELETE FROM public.permissoes");
    expect(etapa7).toContain("'sincronizacao.decidir_bloqueios', 'sincronizacao.vincular_gerentes'");
  });

  it('as duas permissões não existem mais no código', () => {
    expect(TODAS_PERMISSOES).not.toContain('sincronizacao.decidir_bloqueios' as Permissao);
    expect(TODAS_PERMISSOES).not.toContain('sincronizacao.vincular_gerentes' as Permissao);
    expect(PERMISSOES_SENSIVEIS).not.toContain('sincronizacao.decidir_bloqueios' as Permissao);
    expect(PERMISSOES_SENSIVEIS).not.toContain('sincronizacao.vincular_gerentes' as Permissao);
  });

  it('decidir bloqueios volta a valer para quem executa a sincronização', () => {
    const [decidir] = blocos(etapa7, 'CREATE POLICY "bloqueios_sugeridos_decidir"', ';');
    expect(decidir).toContain("has_permission(auth.uid(), 'sincronizacao.executar')");
    expect(decidir).not.toContain('decidir_bloqueios');
  });
});

describe('AdminSincronizacao — uma permissão só controla a tela inteira', () => {
  const fn = readFileSync(
    join(process.cwd(), 'src/pages/admin/AdminSincronizacao.tsx'), 'utf-8'
  );

  it('não existe mais checagem separada por decidir_bloqueios ou vincular_gerentes', () => {
    expect(fn).not.toContain('decidir_bloqueios');
    expect(fn).not.toContain('vincular_gerentes');
  });

  it('todo controle interativo depende só de podeAgir', () => {
    expect(fn).toContain("can('sincronizacao.executar')");
    // Pelo menos os pontos que antes eram gateados por três permissões
    // diferentes agora usam a mesma variável.
    expect((fn.match(/podeAgir/g) ?? []).length).toBeGreaterThanOrEqual(6);
  });
});

describe('simulação aprovada não pode ser editada por quem não tem permissão', () => {
  it('a migration é atômica e confere quem ganha a permissão nova', () => {
    expect(etapa8).toMatch(/^BEGIN;$/m);
    expect(etapa8).toMatch(/^COMMIT;$/m);
    expect(etapa8).toContain('CREATE TEMP TABLE _antes_edicao_aprovada');
    expect(etapa8).toContain("RAISE EXCEPTION 'Migração abortada");
  });

  it('só quem já gerenciava todas as simulações recebe a permissão por padrão', () => {
    const concessao = etapa8.slice(
      etapa8.indexOf('INSERT INTO public.perfil_permissoes'),
      etapa8.indexOf('-- ════', etapa8.indexOf('INSERT INTO public.perfil_permissoes'))
    );
    expect(concessao).toContain("pp.permissao = 'simulacoes.gerenciar_todas'");
    expect(concessao).not.toMatch(/nome IN|Corretor/);
  });

  it('o trigger barra mudança de CONTEÚDO da aprovada, não só de status', () => {
    const [trigger] = blocos(etapa8, 'FUNCTION public.checa_transicao_status_simulacao()', '$$;');
    expect(trigger).toContain("OLD.status = 'aprovada' AND NOT pode_editar_aprovada");
    for (const coluna of ['dados_completos', 'cliente_nome', 'empreendimento', 'valor_venda', 'pro_soluto_final']) {
      expect(trigger).toContain(`NEW.${coluna}`);
    }
    // O bloqueio vem ANTES do retorno antecipado "nada de status mudou" — foi
    // esse retorno que deixava a edição passar.
    expect(trigger.indexOf('pode_editar_aprovada')).toBeLessThan(trigger.indexOf('RETURN NEW;'));
    expect(trigger.indexOf("OLD.status = 'aprovada' AND NOT pode_editar_aprovada"))
      .toBeLessThan(trigger.indexOf('NEW.status IS NOT DISTINCT FROM OLD.status'));
  });

  it('o autor não consegue "desaprovar" a própria simulação para editá-la depois', () => {
    const [trigger] = blocos(etapa8, 'FUNCTION public.checa_transicao_status_simulacao()', '$$;');
    expect(trigger).toContain("OLD.status = 'aprovada' AND NEW.status IS DISTINCT FROM 'aprovada' AND NOT pode_editar_aprovada");
  });

  it('a chave existe no catálogo do código e é tratada como sensível', () => {
    expect(TODAS_PERMISSOES).toContain('simulacoes.editar_aprovada');
    expect(PERMISSOES_SENSIVEIS).toContain('simulacoes.editar_aprovada');
  });

  it('o wizard fica somente leitura e o Resumo recusa salvar', () => {
    const wizard = readFileSync(join(process.cwd(), 'src/components/wizard/ProposalWizard.tsx'), 'utf-8');
    const resumo = readFileSync(join(process.cwd(), 'src/components/wizard/steps/SummaryStep.tsx'), 'utf-8');
    expect(wizard).toContain("(statusSalvo === 'aprovada' || statusSalvo === 'aguardando_aprovacao') && !can('simulacoes.editar_aprovada')");
    expect(wizard).toContain('<fieldset disabled');
    expect(wizard).toContain('somenteLeitura={somenteLeitura}');
    expect(resumo).toMatch(/if \(somenteLeitura\) \{[\s\S]{0,300}return;/);
  });
});

describe('módulo de comissões — permissões e migrations', () => {
  it('a migration é atômica e só o Corretor ganha o portal, com a trava desligada só durante a concessão', () => {
    expect(etapa14).toMatch(/^BEGIN;$/m);
    expect(etapa14).toMatch(/^COMMIT;$/m);
    const concessao = etapa14.slice(etapa14.indexOf('DISABLE TRIGGER'), etapa14.indexOf('ENABLE TRIGGER trg_impede_alterar_perfil_fixo'));
    expect(concessao).toContain("'comissoes.ver_proprias'");
    expect(concessao).toContain("nome = 'Corretor'");
    expect(concessao).not.toMatch(/comissoes\.(lancar|enviar|configurar)/);
  });

  it('Backoffice lança e envia, mas não configura regras nem dados bancários', () => {
    const backoffice = etapa14.slice(etapa14.indexOf("-- Backoffice"), etapa14.indexOf("WHERE nome = 'Backoffice'"));
    expect(backoffice).toContain("'comissoes.lancar'");
    expect(backoffice).toContain("'comissoes.enviar'");
    expect(backoffice).not.toContain("'comissoes.configurar'");
  });

  it('enviar e configurar são sensíveis; a aba Comissões do painel abre para a gestão, mas não para o portal do corretor', () => {
    expect(PERMISSOES_SENSIVEIS).toContain('comissoes.enviar');
    expect(PERMISSOES_SENSIVEIS).toContain('comissoes.configurar');
    for (const p of ['comissoes.lancar', 'comissoes.enviar', 'comissoes.configurar'] as const) expect(PERMISSOES_DO_PAINEL).toContain(p);
    expect(PERMISSOES_DO_PAINEL).not.toContain('comissoes.ver_proprias');
    expect(podeAcessarPainel(pode('comissoes.lancar'))).toBe(true);
    expect(podeAcessarPainel(pode('comissoes.ver_proprias'))).toBe(false);
  });

  it('as tabelas têm prefixo comissoes_ e o RLS pergunta permissões do módulo, nunca papel', () => {
    for (const m of moduloComissoes.matchAll(/CREATE TABLE public\.(\w+)/g)) expect(m[1]).toMatch(/^comissoes_/);
    const semComentarios = moduloComissoes.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(semComentarios).not.toMatch(/eh_admin|eh_autorizado|has_role/);
    const policies = blocos(moduloComissoes, 'CREATE POLICY', ';');
    expect(policies.length).toBeGreaterThan(15);
    for (const p of policies) expect(p).toMatch(/comissoes_pode_ler\(\)|has_permission\(auth\.uid\(\), 'comissoes\./);
  });

  it('a trava de envio ao Sienge (sienge_titulo_*) só é inserida por quem envia, e nunca alterada ou apagada por ele', () => {
    const [inserir] = blocos(moduloComissoes, 'CREATE POLICY "comissoes_configuracoes_envio_inserir"', ';');
    expect(inserir).toContain('sienge_titulo_');
    expect(inserir).toContain("'comissoes.enviar'");
    const [alterar] = blocos(moduloComissoes, 'CREATE POLICY "comissoes_configuracoes_envio_alterar"', ';');
    expect(alterar).not.toContain('sienge_titulo_');
    expect(moduloComissoes).not.toMatch(/comissoes_configuracoes_envio_(apagar|excluir)/);
  });

  it('emitir, cancelar e marcar PDF exigem comissoes.lancar; salvar regra exige comissoes.configurar', () => {
    for (const fn of ['comissoes_emitir_os', 'comissoes_cancelar_os', 'comissoes_marcar_pdf_salvo']) {
      const [corpo] = blocos(moduloComissoes, `FUNCTION public.${fn}(`, '$$;');
      expect(corpo).toContain("has_permission(auth.uid(), 'comissoes.lancar')");
    }
    const [salvar] = blocos(moduloComissoes, 'FUNCTION public.comissoes_salvar_regra(', '$$;');
    expect(salvar).toContain("has_permission(auth.uid(), 'comissoes.configurar')");
  });
});
