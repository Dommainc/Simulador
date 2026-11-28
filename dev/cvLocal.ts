/**
 * Servidor local da reserva no CV: só roda no `vite serve` (nunca vai para a produção).
 * Por ora guarda a configuração por empreendimento em `.cv-local/config.json` (fora do git),
 * porque ainda não há migration autorizada. Nada aqui fala com o CV.
 */
import type { Plugin } from 'vite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { normalizarConfigReserva } from '../src/lib/reservaCvConfig';
import {
  criar, estadoDaIntegracao, estadoDaReserva, gravarParametros, gravarSeries, lerParametros, lerSeries,
  simular, sugerirSeries, tabelasDoEmpreendimento, type PedidoReserva,
} from './cvReservaLocal';

const PASTA = join(process.cwd(), '.cv-local');
const ARQUIVO = join(PASTA, 'config.json');

export function lerConfigs(): Record<string, unknown> {
  if (!existsSync(ARQUIVO)) return {};
  try {
    return JSON.parse(readFileSync(ARQUIVO, 'utf-8'));
  } catch {
    return {};
  }
}

export function gravarConfig(empreendimentoId: string, bruto: unknown) {
  const config = normalizarConfigReserva(bruto);
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(ARQUIVO, JSON.stringify({ ...lerConfigs(), [empreendimentoId]: config }, null, 2), 'utf-8');
  return config;
}

const lerCorpo = (req: NodeJS.ReadableStream): Promise<unknown> =>
  new Promise((resolve) => {
    let texto = '';
    req.on('data', (c) => (texto += c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(texto || '{}'));
      } catch {
        resolve({});
      }
    });
  });

export function cvLocal(): Plugin {
  return {
    name: 'cv-local',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__cv-local/config', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        const id = decodeURIComponent((req.url || '/').split('?')[0].replace(/^\//, ''));
        if (req.method === 'GET' && !id) return json(200, lerConfigs());
        if (req.method === 'PUT' && id) return json(200, gravarConfig(id, await lerCorpo(req)));
        return json(405, { erro: 'Método não permitido.' });
      });

      // idserie do CV por tipo de série (configuração de uma vez só para a conta do CV).
      server.middlewares.use('/__cv-local/series', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        if (req.method === 'POST' && (req.url || '').split('?')[0] === '/sugestao') {
          try {
            const { tipos } = (await lerCorpo(req)) as { tipos?: string[] };
            return json(200, await sugerirSeries(Array.isArray(tipos) ? tipos.map(String) : []));
          } catch (e: any) {
            return json(500, { erro: String(e?.message ?? e) });
          }
        }
        if (req.method === 'GET') return json(200, lerSeries());
        if (req.method === 'PUT') return json(200, gravarSeries(await lerCorpo(req)));
        return json(405, { erro: 'Método não permitido.' });
      });

      // Parâmetros da integração (aba Parâmetros): forma de pagamento, juros, empreendimento no CV.
      server.middlewares.use('/__cv-local/parametros', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        if (req.method === 'GET') return json(200, { ...lerParametros(), integracao: estadoDaIntegracao() });
        if (req.method === 'PUT') return json(200, { ...gravarParametros(await lerCorpo(req)), integracao: estadoDaIntegracao() });
        return json(405, { erro: 'Método não permitido.' });
      });

      // Tabelas de preço utilizáveis de um empreendimento do CV (só leitura).
      server.middlewares.use('/__cv-local/tabelas', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        const id = decodeURIComponent((req.url || '/').split('?')[0].replace(/^\//, ''));
        if (req.method !== 'GET' || !/^\w+$/.test(id)) return json(400, { erro: 'Informe o id do empreendimento no CV.' });
        try {
          return json(200, await tabelasDoEmpreendimento(id));
        } catch (e: any) {
          return json(500, { erro: String(e?.message ?? e) });
        }
      });

      // Reserva: simular (só leituras), criar (com todas as travas) e consultar o andamento.
      server.middlewares.use('/__cv-local/reserva', async (req, res) => {
        const json = (status: number, corpo: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(corpo));
        };
        const acao = (req.url || '/').split('?')[0].replace(/^\//, '');
        const ssrLoad = (url: string) => server.ssrLoadModule(url) as Promise<Record<string, any>>;
        try {
          if (req.method === 'GET' && acao.startsWith('estado/')) return json(200, estadoDaReserva(decodeURIComponent(acao.slice(7))));
          if (req.method !== 'POST') return json(405, { erro: 'Método não permitido.' });
          const pedido = (await lerCorpo(req)) as PedidoReserva;
          if (!pedido?.simulacao?.id) return json(400, { erro: 'Simulação ausente.' });
          if (acao === 'simular') return json(200, await simular(pedido, ssrLoad));
          if (acao === 'criar') {
            const r = await criar(pedido, ssrLoad);
            return json(r.status, r.corpo);
          }
          return json(404, { erro: 'Ação desconhecida.' });
        } catch (e: any) {
          return json(500, { erro: String(e?.message ?? e) });
        }
      });
    },
  };
}
