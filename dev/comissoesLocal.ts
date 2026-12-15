/**
 * Servidor local do módulo de comissões (só no `vite serve`; nunca vai para a produção).
 *
 * Faz o papel do banco e das edge functions enquanto as migrations não forem aplicadas:
 *   POST /__comissoes/db                 consulta/grava nas tabelas (dev/comissoes/armazem.ts), com as regras de acesso
 *   POST /__comissoes/rpc/<função>       emitir_os, cancelar_os, marcar_pdf_salvo, salvar_regra
 *   POST /__comissoes/fn/cv-proxy        CV (supabase/functions/_shared/comissoes/cvProxy.ts)
 *   POST /__comissoes/fn/sienge-proxy    Sienge (…/siengeProxy.ts)
 *   POST /__comissoes/storage/upload|download   PDF das OS
 *   POST /__comissoes/pagamentos         lê no Sienge a baixa dos títulos enviados (comissoes.enviar)
 *   POST /__comissoes/portal             comissões do corretor logado (só as dele)
 *   POST /__comissoes/aprovacoes|aprovar alçadas de aprovação da comissão (dev/comissoes/aprovacoes.ts)
 *   POST /__comissoes/substituir         botão "Substituir agora": roda o robô neste computador (comissoes.enviar)
 *   (sem rota)                           a cada 15 s o servidor executa sozinho a substituição que estiver na fila
 *   POST /__comissoes/robo/proximo|resultado   fila de substituição da PRC, só para o robô (robo-sienge/), com o
 *                                        segredo ROBO_SIENGE_SEGREDO no cabeçalho x-robo-segredo
 *
 * Quem chama é identificado pelo token do Supabase (Authorization: Bearer), conferido no próprio Supabase; as
 * permissões vêm do perfil da pessoa. Credenciais do CV e do Sienge ficam em supabase/functions/.env e nunca saem daqui.
 * Escrita no CV e no Sienge só com o interruptor ligado no .env (CVCRM_PERMITIR_COMISSAO / SIENGE_PERMITIR_ENVIO).
 * Com SIENGE_SIMULAR=sim vale o modo de teste (dev/comissoes/simulacao.ts): nada é gravado no CV nem no Sienge.
 */
import type { Plugin, ViteDevServer } from 'vite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { request as httpsRequest } from 'node:https';
import { Armazem, ErroArmazem, type Acesso } from './comissoes/armazem';
import { prepararPastaDeTeste, siengeSimulado } from './comissoes/simulacao';
import { decidirAprovacao, listarAprovacoes } from './comissoes/aprovacoes';
import { atenderCV, type AmbienteCV } from '../supabase/functions/_shared/comissoes/cvProxy';
import { atenderSienge, type AmbienteSienge } from '../supabase/functions/_shared/comissoes/siengeProxy';
import type { RespostaHTTP } from '../supabase/functions/_shared/comissoes/cvHttp';
import { limparSegredo } from '../supabase/functions/_shared/comissoes/cvFiltro';
import { atualizarPagamentos, portalDoCorretor, ErroDeAcesso, type DadosComissoes } from '../supabase/functions/_shared/comissoes/rotinas';
import { acessoComissoes } from '../src/lib/comissoes/permissoes';
import { CHAVE_MODO_ROBO, modoDoRobo } from '../src/lib/comissoes/sienge/filaSubstituicao';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LIMITE_CORPO = 20 * 1024 * 1024;

type Quem = Acesso & { idCorretorCv: string | null; verProprias: boolean; nome: string; idTime: string | null; gerenteDeTime: boolean };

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

const ligado = (v: string | undefined) => /^(sim|true|1)$/i.test(String(v ?? '').trim());

/** "domma", "domma.cvcrm.com.br" ou "https://domma.cvcrm.com.br/" → https://domma.cvcrm.com.br */
function baseDoCV(dominio: string): string {
  const d = dominio.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return `https://${d.includes('.') ? d : `${d}.cvcrm.com.br`}`;
}

/** GET com corpo pelo node:https (o CV lê os parâmetros do corpo). */
function requisitarComCorpo(url: URL, headers: Record<string, string>, corpo: string): Promise<RespostaHTTP> {
  return new Promise((resolve, reject) => {
    // Ao contrário do fetch, o cliente https do Node aceita corpo num GET.
    const req = httpsRequest(
      { method: 'GET', host: url.hostname, port: Number(url.port) || 443, path: `${url.pathname}${url.search}`,
        headers: { ...headers, Accept: 'application/json', 'Accept-Encoding': 'identity', 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(corpo) }, timeout: 25000 },
      (res) => {
        const partes: Buffer[] = [];
        res.on('data', (c: Buffer) => partes.push(c));
        res.on('end', () => {
          const h: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) h[k] = Array.isArray(v) ? v.join(', ') : String(v);
          resolve({ status: res.statusCode ?? 0, headers: h, corpo: Buffer.concat(partes).toString('utf-8') });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('tempo esgotado ao falar com o CV')));
    req.on('error', reject);
    req.end(corpo);
  });
}

export function comissoesLocal(): Plugin {
  let supabaseUrl = '';
  let supabaseChave = '';
  return {
    name: 'comissoes-local',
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
      supabaseChave = config.env.VITE_SUPABASE_PUBLISHABLE_KEY || /SUPABASE_PUBLISHABLE_KEY = [^"]*"([^"]+)"/.exec(doCliente)?.[1] || '';
    },
    configureServer(server: ViteDevServer) {
      const raiz = server.config.root;
      // Lido uma vez: o modo decide a pasta dos dados, então trocar exige reiniciar o servidor.
      const emTeste = ligado(lerEnv(raiz).SIENGE_SIMULAR);
      const pastaOficial = join(raiz, '.comissoes-local');
      const pasta = emTeste ? join(raiz, '.comissoes-teste') : pastaOficial;
      if (emTeste) {
        prepararPastaDeTeste(pastaOficial, pasta);
        server.config.logger.info('[comissoes] MODO DE TESTE: nada é enviado ao Sienge nem ao CV (dados em .comissoes-teste).');
      }
      const armazem = new Armazem(pasta);
      const simulado = siengeSimulado(fetch);
      const cacheQuem = new Map<string, { em: number; quem: Quem }>();

      const rest = async (caminho: string, token: string) => {
        const r = await fetch(`${supabaseUrl}${caminho}`, { headers: { apikey: supabaseChave, Authorization: `Bearer ${token}` } });
        if (!r.ok) throw new ErroArmazem('auth', `O Supabase recusou a consulta (${r.status}).`, 401);
        return r.json();
      };

      /** Quem chamou, pelo token do Supabase: usuário, e-mail, permissões do perfil e vínculo com o CV. */
      async function identificar(autorizacao: string | undefined): Promise<Quem> {
        const token = /^Bearer\s+(.+)$/i.exec(autorizacao ?? '')?.[1];
        if (!token) throw new ErroArmazem('auth', 'Entre no sistema para usar o módulo de comissões.', 401);
        const guardado = cacheQuem.get(token);
        if (guardado && Date.now() - guardado.em < 60_000) return guardado.quem;
        const usuario = (await rest('/auth/v1/user', token)) as { id?: string; email?: string };
        const userId = String(usuario?.id ?? '');
        if (!userId) throw new ErroArmazem('auth', 'Sessão inválida.', 401);
        const [perfil] = (await rest(`/rest/v1/profiles?select=cvcrm_corretor_id,cvcrm_idtime,full_name,email,is_blocked&user_id=eq.${encodeURIComponent(userId)}`, token)) as Record<string, unknown>[];
        if (perfil?.is_blocked) throw new ErroArmazem('auth', 'Conta bloqueada.', 403);
        const [vinculo] = (await rest(`/rest/v1/usuario_perfil?select=perfil_id&user_id=eq.${encodeURIComponent(userId)}`, token)) as { perfil_id?: string }[];
        const chaves = new Set<string>();
        if (vinculo?.perfil_id) {
          for (const p of (await rest(`/rest/v1/perfil_permissoes?select=permissao&perfil_id=eq.${encodeURIComponent(vinculo.perfil_id)}`, token)) as { permissao: string }[]) chaves.add(p.permissao);
        }
        const idCv = perfil?.cvcrm_corretor_id === null || perfil?.cvcrm_corretor_id === undefined || String(perfil.cvcrm_corretor_id).trim() === '' ? null : String(perfil.cvcrm_corretor_id).trim();
        const a = acessoComissoes((c) => chaves.has(c), { pisoLocal: true, temCorretorCv: !!idCv });
        const quem: Quem = { userId, email: String(usuario?.email ?? perfil?.email ?? '').toLowerCase(), lancar: a.lancar, enviar: a.enviar, configurar: a.configurar, verProprias: a.verProprias, idCorretorCv: idCv, nome: String(perfil?.full_name ?? ''), idTime: perfil?.cvcrm_idtime ? String(perfil.cvcrm_idtime) : null,
          gerenteDeTime: chaves.has('simulacoes.ver_do_time') && !chaves.has('simulacoes.ver_todas') && !chaves.has('simulacoes.gerenciar_todas') };
        cacheQuem.set(token, { em: Date.now(), quem });
        return quem;
      }

      /** Quem chama, como aprovador: o gerente de time aprova as vendas dos corretores do time dele. */
      async function comoAprovador(quem: Quem, autorizacao: string | undefined) {
        let corretoresDoTime: string[] = [];
        if (quem.gerenteDeTime && quem.idTime) {
          const token = /^Bearer\s+(.+)$/i.exec(autorizacao ?? '')?.[1] ?? '';
          try {
            const time = (await rest(`/rest/v1/profiles?select=cvcrm_corretor_id&cvcrm_idtime=eq.${encodeURIComponent(quem.idTime)}`, token)) as { cvcrm_corretor_id?: unknown }[];
            corretoresDoTime = time.map((p) => String(p.cvcrm_corretor_id ?? '').trim()).filter(Boolean);
          } catch {
            corretoresDoTime = []; // sem a lista do time, ainda vale o nome do gerente na OS
          }
        }
        return { nome: quem.nome, email: quem.email, admin: quem.configurar, corretoresDoTime, podeGerir: quem.lancar || quem.enviar || quem.configurar };
      }

      const ambienteCV = (quem: Quem): AmbienteCV | null => {
        const env = lerEnv(raiz);
        const token = limparSegredo(env.CVCRM_TOKEN);
        if (!env.CVCRM_DOMAIN || !token.valido) return null;
        return {
          base: baseDoCV(env.CVCRM_DOMAIN),
          token: token.valor,
          email: limparSegredo(env.CVCRM_EMAIL).valor || undefined,
          senha: limparSegredo(env.CVCRM_SENHA).valor || undefined,
          tokenV3: limparSegredo(env.CVCRM_TOKEN_V3).valor || undefined,
          reservasEscrita: String(env.CVCRM_RESERVAS_ESCRITA ?? '').split(',').map((s) => s.trim()).filter(Boolean),
          escritaLigada: !emTeste && ligado(env.CVCRM_PERMITIR_COMISSAO),
          pode: (acao) => (acao === 'ler' ? quem.lancar || quem.enviar || quem.configurar : acao === 'enviar' ? quem.enviar : quem.configurar),
          requisitarComCorpo,
          fetch,
          log: (m) => server.config.logger.info(`[comissoes] ${m}`),
        };
      };

      const ambienteSienge = (quem: Quem): AmbienteSienge => {
        const env = lerEnv(raiz);
        return {
          subdominio: limparSegredo(env.SIENGE_SUBDOMINIO).valor,
          usuario: limparSegredo(env.SIENGE_USUARIO).valor,
          senha: limparSegredo(env.SIENGE_SENHA).valor,
          escritaLigada: emTeste || ligado(env.SIENGE_PERMITIR_ENVIO),
          pode: (acao) => (acao === 'ler' ? quem.lancar || quem.enviar || quem.configurar : acao === 'enviar' ? quem.enviar : quem.configurar),
          fetch: emTeste ? simulado : fetch,
          jaEnviado: async (doc) => armazem.lerConfig(`sienge_titulo_${doc}`) !== null,
          registrarEnvio: async (doc, registro) => armazem.gravarConfig(`sienge_titulo_${doc}`, JSON.stringify(registro)),
          log: (m) => server.config.logger.info(`[comissoes] ${m}`),
        };
      };

      const dados: DadosComissoes = {
        configuracoes: async () => new Map(armazem.linhas('configuracoes').map((c) => [String(c.chave), String(c.valor)])),
        gravarConfig: async (chave, valor) => armazem.gravarConfig(chave, valor),
        linhas: async (tabela) => armazem.linhas(tabela),
      };

      /** As rotinas conferem títulos já enviados: a leitura no Sienge vale mesmo para quem não lança vendas. */
      const siengeParaRotinas = (quem: Quem) => ambienteSienge({ ...quem, lancar: true });

      async function portal(quem: Quem, ssr: (u: string) => Promise<Record<string, any>>, comoCorretor: string | null) {
        const [mod, agenda] = await Promise.all([ssr('/src/lib/comissoes/portal/portal.ts'), ssr('/src/lib/comissoes/sienge/agenda.ts')]);
        const regras = { linhasDasOS: mod.linhasDasOS, ordenarLinhas: mod.ordenarLinhas, resumir: mod.resumir, diaDoPagamento: agenda.diaDoPagamento };
        return portalDoCorretor(quem, comoCorretor, { dados, sienge: siengeParaRotinas(quem), regras });
      }

      const carregarRobo = () => server.ssrLoadModule('/dev/comissoes/substituirAgora.ts') as Promise<Record<string, any>>;
      const contextoDoRobo = () => {
        const env = lerEnv(raiz);
        return { armazem, env, escritaLigada: !emTeste && ligado(env.SIENGE_PERMITIR_ENVIO), raiz, log: (m: string) => server.config.logger.info(`[comissoes] ${m}`) };
      };

      // Substituição automática: a NF criada entra na fila e o servidor executa, sem ninguém clicar.
      // Em teste, o robô não roda: ele mexe na tela do Sienge de verdade.
      if (server.httpServer && !process.env.VITEST && !emTeste) {
        const ronda = setInterval(async () => {
          try {
            if (modoDoRobo(armazem.lerConfig(CHAVE_MODO_ROBO)) === 'desligado') return;
            if (!armazem.linhas('sienge_substituicoes').some((p) => p.status === 'pendente' || p.status === 'executando')) return;
            (await carregarRobo()).substituirPendente(contextoDoRobo());
          } catch (e) {
            server.config.logger.error(`[comissoes] robô: ${e instanceof Error ? e.message : String(e)}`);
          }
        }, 15_000);
        server.httpServer.once('close', () => clearInterval(ronda));
      }

      server.middlewares.use('/__comissoes', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify(corpo));
        };
        if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return json(403, { message: 'Disponível apenas neste computador.' });
        if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
        try {
          const partes: Buffer[] = [];
          let total = 0;
          for await (const parte of req) {
            total += (parte as Buffer).length;
            if (total > LIMITE_CORPO) return json(413, { message: 'Pedido grande demais.' });
            partes.push(parte as Buffer);
          }
          const corpo = JSON.parse(Buffer.concat(partes).toString('utf-8') || '{}');
          const rota = (req.url ?? '/').split('?')[0];
          // O robô não tem usuário: entra pelo segredo combinado, e só alcança a fila de substituição.
          if (rota.startsWith('/robo/')) {
            const env = lerEnv(raiz);
            const segredo = limparSegredo(env.ROBO_SIENGE_SEGREDO).valor;
            if (!segredo || req.headers['x-robo-segredo'] !== segredo) return json(403, { message: 'Segredo do robô ausente ou diferente (ROBO_SIENGE_SEGREDO).' });
            if (rota === '/robo/proximo') {
              let modo = emTeste ? 'desligado' : modoDoRobo(armazem.lerConfig(CHAVE_MODO_ROBO));
              let aviso: string | null = null;
              if (modo === 'ligado' && !ligado(env.SIENGE_PERMITIR_ENVIO)) {
                modo = 'desligado';
                aviso = 'O robô está ligado, mas a escrita no Sienge está desligada neste ambiente (SIENGE_PERMITIR_ENVIO).';
              }
              return json(200, { data: { modo, pedido: armazem.reivindicarSubstituicao(modo), aviso } });
            }
            if (rota === '/robo/resultado') {
              const print = typeof corpo.printBase64 === 'string' && corpo.printBase64 ? Buffer.from(corpo.printBase64, 'base64') : null;
              const r = corpo.resultado ?? {};
              const resultado = { ok: r.ok === true, mensagem: String(r.mensagem ?? ''), testeSeco: r.testeSeco === true, definitivo: r.definitivo === true };
              return json(200, { data: armazem.terminarSubstituicao(String(corpo.id), resultado, print) });
            }
            return json(404, { message: 'Rota desconhecida.' });
          }
          const quem = await identificar(req.headers.authorization);
          const ssr = (u: string) => server.ssrLoadModule(u) as Promise<Record<string, any>>;

          if (rota === '/db') return json(200, armazem.consultar(corpo, quem));
          if (rota.startsWith('/rpc/')) return json(200, { data: armazem.rpc(decodeURIComponent(rota.slice(5)), corpo, quem) });
          if (rota === '/fn/cv-proxy') {
            const amb = ambienteCV(quem);
            if (!amb) return json(503, { erro: 'cv_nao_configurado', mensagem: 'Faltam CVCRM_DOMAIN e CVCRM_TOKEN em supabase/functions/.env.' });
            const r = await atenderCV(corpo, amb);
            return json(r.status, r.corpo);
          }
          if (rota === '/fn/sienge-proxy') {
            const r = await atenderSienge(corpo, ambienteSienge(quem));
            return json(r.status, r.corpo);
          }
          if (rota === '/storage/upload') return json(200, { data: armazem.enviarArquivo(String(corpo.bucket), String(corpo.caminho), String(corpo.base64), quem) });
          if (rota === '/storage/download') {
            if (!(quem.lancar || quem.enviar || quem.configurar)) throw new ErroArmazem('42501', 'Acesso não autorizado.', 403);
            return json(200, { data: { base64: armazem.lerArquivo(String(corpo.bucket), String(corpo.caminho)).toString('base64'), tipo: 'application/pdf' } });
          }
          if (rota === '/pagamentos') {
            if (!quem.enviar) throw new ErroArmazem('42501', 'Só quem envia ao Sienge atualiza os pagamentos.', 403);
            const docs = Array.isArray(corpo.documentos) ? corpo.documentos.map(String) : null;
            return json(200, { data: await atualizarPagamentos(dados, siengeParaRotinas(quem), docs, true) });
          }
          if (rota === '/modo') return json(200, { data: { teste: emTeste } });
          if (rota === '/aprovacoes') return json(200, { data: listarAprovacoes(armazem, await comoAprovador(quem, req.headers.authorization), emTeste) });
          if (rota === '/aprovar') return json(200, { data: decidirAprovacao(armazem, await comoAprovador(quem, req.headers.authorization), corpo, emTeste) });
          if (rota === '/substituir') {
            if (emTeste) return json(409, { message: 'No modo de teste o robô não roda.' });
            if (!quem.enviar) throw new ErroArmazem('42501', 'Só quem envia ao Sienge faz a substituição.', 403);
            const inicio = (await carregarRobo()).iniciarSubstituicao(String(corpo.id), contextoDoRobo());
            return inicio.ok ? json(200, { data: inicio.pedido }) : json(409, { message: inicio.motivo });
          }
          if (rota === '/portal') return json(200, { data: await portal(quem, ssr, corpo.comoCorretor != null ? String(corpo.comoCorretor) : null) });
          return json(404, { message: 'Rota desconhecida.' });
        } catch (e) {
          if (e instanceof ErroArmazem || e instanceof ErroDeAcesso) return json(e.status, { message: e.message, code: e.code });
          server.config.logger.error(`[comissoes] ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
          return json(500, { message: e instanceof Error ? e.message : String(e) });
        }
      });
    },
  };
}
