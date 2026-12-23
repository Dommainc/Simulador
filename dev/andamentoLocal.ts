/**
 * Andamento no CV em modo local: o mesmo que a função cv-andamento faz, mas rodando no
 * `vite serve` (nunca vai para a produção). Serve para testar antes de publicar a função.
 *
 * - Lê o CVDW (só leitura) com as credenciais de supabase/functions/.env.
 * - Grava os campos cv_* das simulações e a cv_andamento_config com a SUPABASE_SERVICE_ROLE_KEY
 *   do mesmo arquivo (as colunas cv_* não são usadas pelo sistema em produção).
 * - Exige a sessão de quem chama e respeita os 30 minutos entre leituras, como a função.
 *   `?forcar=1` ignora os 30 minutos (útil para conferir no local).
 */
import type { Plugin } from 'vite';
import https from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { comEspera, LimiteDoCv, limitouConsultas, precisaAtualizar, sincronizarAndamento, type LerPagina } from '../supabase/functions/_shared/andamentoCv';
import { bancoDoAndamento } from '../supabase/functions/_shared/andamentoCvBanco';

function lerEnv(raiz: string): Record<string, string> {
  const env: Record<string, string> = {};
  const arq = join(raiz, 'supabase', 'functions', '.env');
  if (!existsSync(arq)) return env;
  for (const linha of readFileSync(arq, 'utf-8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linha);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

const hostDoCV = (dominio: string) => {
  const d = dominio.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return d.includes('.') ? d : `${d}.cvcrm.com.br`;
};

/** GET com corpo no CVDW (o fetch do Node não aceita corpo em GET). */
function lerDoCvdw(env: Record<string, string>): LerPagina {
  return (caminho, pagina, aPartirDe) => new Promise((ok, erro) => {
    const parametros: Record<string, unknown> = { pagina, registros_por_pagina: 500 };
    if (aPartirDe) parametros.a_partir_data_referencia = aPartirDe;
    const corpo = JSON.stringify(parametros);
    const r = https.request({
      host: hostDoCV(env.CVCRM_DOMAIN ?? ''),
      path: `/api/v1/cvdw${caminho}`,
      method: 'GET',
      timeout: 25_000,
      headers: {
        email: env.CVCRM_EMAIL ?? '', token: env.CVCRM_TOKEN ?? '', accept: 'application/json',
        'content-type': 'application/json', 'content-length': Buffer.byteLength(corpo),
      },
    }, (res) => {
      let texto = '';
      res.on('data', (c) => (texto += c));
      res.on('end', () => {
        if (res.statusCode === 204) return ok({ dados: [], total_de_paginas: 0 });
        if (limitouConsultas(res.statusCode ?? 0, texto)) return erro(new LimiteDoCv(`CV respondeu ${res.statusCode} em ${caminho}`));
        if (res.statusCode !== 200) return erro(new Error(`CV respondeu ${res.statusCode} em ${caminho}`));
        try {
          const j = JSON.parse(texto || '{}');
          ok({ dados: Array.isArray(j?.dados) ? j.dados : [], total_de_paginas: Number(j?.total_de_paginas) || 0 });
        } catch {
          erro(new Error(`Resposta ilegível do CV em ${caminho}`));
        }
      });
    });
    r.on('timeout', () => r.destroy(new Error('tempo esgotado ao falar com o CV')));
    r.on('error', erro);
    r.write(corpo);
    r.end();
  });
}

export function andamentoLocal(): Plugin {
  let supabaseUrl = '';
  return {
    name: 'andamento-cv-local',
    apply: 'serve',
    configResolved(config) {
      const doCliente = (() => {
        try {
          return readFileSync(join(config.root, 'src', 'integrations', 'supabase', 'client.ts'), 'utf-8');
        } catch {
          return '';
        }
      })();
      supabaseUrl = config.env.VITE_SUPABASE_URL || /SUPABASE_URL = [^"]*"([^"]+)"/.exec(doCliente)?.[1] || '';
    },
    configureServer(server) {
      const raiz = server.config.root;
      let rodando: Promise<unknown> | null = null;

      server.middlewares.use('/__cv-local/andamento', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        if (req.method !== 'POST') return json(405, { error: 'Use POST' });
        const env = lerEnv(raiz);
        if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.CVCRM_DOMAIN || !env.CVCRM_TOKEN) {
          return json(503, { error: 'Faltam SUPABASE_SERVICE_ROLE_KEY, CVCRM_DOMAIN ou CVCRM_TOKEN em supabase/functions/.env.' });
        }
        const admin = createClient(supabaseUrl, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
        const token = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization ?? ''))?.[1];
        if (!token) return json(401, { error: 'Unauthorized' });
        const { data, error } = await admin.auth.getUser(token);
        if (error || !data?.user) return json(401, { error: 'Unauthorized' });

        try {
          const forcar = /[?&]forcar=1\b/.test(req.url ?? '');
          const { data: cfg } = await admin.from('cv_andamento_config').select('sincronizado_em, ultimo_erro').eq('id', true).maybeSingle();
          if (!forcar && !precisaAtualizar(cfg?.sincronizado_em, new Date(), cfg?.ultimo_erro)) return json(200, { atualizado: false, sincronizado_em: cfg?.sincronizado_em });
          // Uma leitura por vez: dois cliques seguidos esperam a mesma rodada.
          rodando ??= sincronizarAndamento({ ...bancoDoAndamento(admin), ler: comEspera(lerDoCvdw(env)) }).finally(() => { rodando = null; });
          const resumo = await rodando;
          server.config.logger.info(`[andamento-cv] ${JSON.stringify(resumo)}`);
          return json(200, { atualizado: true, ...(resumo as object) });
        } catch (e) {
          server.config.logger.error(`[andamento-cv] falha: ${(e as Error)?.message ?? e}`);
          return json(502, { error: 'Falha ao ler o CV' });
        }
      });
    },
  };
}
