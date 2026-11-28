/**
 * API LOCAL de assinatura (só no servidor de desenvolvimento).
 *
 * Enquanto a função do Supabase e a tabela de status não são publicadas, a tela fala
 * com estes endpoints, que usam o mesmo módulo do DocuSign (supabase/functions/_shared)
 * e guardam o status em .docusign-local/envelopes.json (ignorado pelo git). Nada daqui
 * entra no build de produção: o plugin só existe em `vite serve`.
 *
 *   GET  /api/docusign/lista                        → { [simulacaoId]: registro }
 *   POST /api/docusign/enviar    { simulacaoId, pdfBase64, nomeArquivo, assunto, corpo,
 *                                   signatarios, marcadoresAssinatura, marcadoresTermo }
 *   POST /api/docusign/atualizar { simulacaoId }    → consulta o DocuSign e grava
 *   POST /api/docusign/anular    { simulacaoId }
 *   GET  /api/docusign/baixar?simulacaoId=...       → PDF assinado
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import {
  configDoAmbiente,
  criarClienteDocusign,
  type DadosEnvelope,
  type EnvelopeStatus,
} from '../supabase/functions/_shared/docusign';

export interface RegistroLocal {
  envelopeId: string;
  status: string;
  signatarios: { ordem: number; nome: string; email: string; status: string; assinadoEm: string | null }[];
  enviadoEm: string;
  /** Quando o PDF assinado foi guardado em .docusign-local/assinados/ (só depois de concluir). */
  pdfAssinadoEm?: string;
}

export interface ArmazenamentoLocal {
  ler(): Record<string, RegistroLocal>;
  gravar(todos: Record<string, RegistroLocal>): void;
  /** Guarda o PDF assinado da simulação (opcional: o arquivo local implementa, os testes podem não). */
  guardarPdf?(simulacaoId: string, bytes: Uint8Array): void;
}

export type ClienteDocusign = ReturnType<typeof criarClienteDocusign>;

export interface RequisicaoLocal {
  metodo: string;
  rota: string;
  query: URLSearchParams;
  corpo: Record<string, unknown>;
}

export type RespostaLocal =
  | { status: number; json: unknown }
  | { status: number; pdf: Uint8Array; nomeArquivo: string };

const erro = (status: number, mensagem: string): RespostaLocal => ({ status, json: { erro: mensagem } });

function doEnvelope(e: EnvelopeStatus, anterior: RegistroLocal): RegistroLocal {
  return {
    envelopeId: e.envelopeId,
    status: e.status,
    signatarios: e.signatarios,
    enviadoEm: anterior.enviadoEm,
    ...(anterior.pdfAssinadoEm ? { pdfAssinadoEm: anterior.pdfAssinadoEm } : {}),
  };
}

/** Regras dos endpoints, sem HTTP: recebe a requisição já lida e devolve a resposta. */
export async function tratarRequisicao(
  req: RequisicaoLocal,
  cliente: ClienteDocusign,
  loja: ArmazenamentoLocal,
  agora: () => string = () => new Date().toISOString(),
): Promise<RespostaLocal> {
  const { metodo, rota, query, corpo } = req;

  if (metodo === 'GET' && rota === '/lista') return { status: 200, json: loja.ler() };

  if (metodo === 'POST' && rota === '/enviar') {
    const simulacaoId = String(corpo.simulacaoId ?? '');
    if (!simulacaoId) return erro(400, 'simulacaoId é obrigatório.');
    const dados = corpo as unknown as DadosEnvelope & { simulacaoId: string };
    if (!dados.pdfBase64 || !Array.isArray(dados.signatarios)) return erro(400, 'PDF e signatários são obrigatórios.');

    const todos = loja.ler();
    const atual = todos[simulacaoId];
    if (atual && (atual.status === 'enviado' || atual.status === 'em_assinatura' || atual.status === 'assinado')) {
      return erro(409, 'Esta simulação já tem uma assinatura em andamento ou concluída.');
    }

    const r = await cliente.criarEnvelope({
      pdfBase64: dados.pdfBase64,
      nomeArquivo: dados.nomeArquivo,
      assunto: dados.assunto,
      corpo: dados.corpo,
      signatarios: dados.signatarios,
      marcadoresAssinatura: dados.marcadoresAssinatura,
      marcadoresTermo: dados.marcadoresTermo ?? [],
      expiraEmDias: dados.expiraEmDias,
    });
    const registro: RegistroLocal = {
      envelopeId: r.envelopeId,
      status: r.status,
      // Assinatura em ordem: o primeiro já recebeu o e-mail, os demais aguardam a vez.
      signatarios: dados.signatarios.map((s, i) => ({
        ordem: i + 1,
        nome: s.nome,
        email: s.email,
        status: i === 0 ? 'enviado' : 'aguardando',
        assinadoEm: null,
      })),
      enviadoEm: agora(),
    };
    todos[simulacaoId] = registro;
    loja.gravar(todos);
    return { status: 200, json: registro };
  }

  if (metodo === 'POST' && (rota === '/atualizar' || rota === '/anular')) {
    const simulacaoId = String(corpo.simulacaoId ?? '');
    const todos = loja.ler();
    const registro = todos[simulacaoId];
    if (!registro) return erro(404, 'Esta simulação não tem envio para assinatura.');

    if (rota === '/anular') {
      await cliente.anularEnvelope(registro.envelopeId, 'Envio anulado pelo usuário');
      todos[simulacaoId] = { ...registro, status: 'anulado' };
    } else {
      todos[simulacaoId] = doEnvelope(await cliente.consultarEnvelope(registro.envelopeId), registro);
      // Concluído: guarda o PDF assinado uma única vez. Se o download falhar, o status
      // concluído já vale e a próxima atualização tenta de novo.
      const atual = todos[simulacaoId];
      if (atual.status === 'assinado' && !atual.pdfAssinadoEm && loja.guardarPdf) {
        try {
          loja.guardarPdf(simulacaoId, await cliente.baixarAssinado(atual.envelopeId));
          todos[simulacaoId] = { ...atual, pdfAssinadoEm: agora() };
        } catch {
          // fica sem pdfAssinadoEm
        }
      }
    }
    loja.gravar(todos);
    return { status: 200, json: todos[simulacaoId] };
  }

  if (metodo === 'GET' && rota === '/baixar') {
    const simulacaoId = query.get('simulacaoId') ?? '';
    const registro = loja.ler()[simulacaoId];
    if (!registro) return erro(404, 'Esta simulação não tem envio para assinatura.');
    if (registro.status !== 'assinado') return erro(409, 'O PDF assinado só fica disponível quando todos assinarem.');
    return { status: 200, pdf: await cliente.baixarAssinado(registro.envelopeId), nomeArquivo: 'intencao-assinada.pdf' };
  }

  return erro(404, 'Rota inexistente.');
}

function lerEnv(caminho: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const linha of readFileSync(caminho, 'utf-8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let valor = m[2];
    if (/^".*"$/.test(valor) || /^'.*'$/.test(valor)) valor = valor.slice(1, -1);
    env[m[1]] = valor;
  }
  return env;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LIMITE_CORPO = 25 * 1024 * 1024; // PDF em base64

export function docusignLocal(): Plugin {
  return {
    name: 'docusign-local',
    apply: 'serve',
    configureServer(server) {
      const raiz = server.config.root;
      const arquivoLoja = join(raiz, '.docusign-local', 'envelopes.json');
      const loja: ArmazenamentoLocal = {
        ler: () => (existsSync(arquivoLoja) ? JSON.parse(readFileSync(arquivoLoja, 'utf-8')) : {}),
        gravar: (todos) => {
          mkdirSync(dirname(arquivoLoja), { recursive: true });
          writeFileSync(arquivoLoja, JSON.stringify(todos, null, 2));
        },
        guardarPdf: (simulacaoId, bytes) => {
          const pasta = join(dirname(arquivoLoja), 'assinados');
          mkdirSync(pasta, { recursive: true });
          // O id vem do banco, mas o nome do arquivo não pode escapar da pasta.
          writeFileSync(join(pasta, `${simulacaoId.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`), bytes);
        },
      };

      let cliente: ClienteDocusign | null = null;
      const obterCliente = (): ClienteDocusign => {
        if (!cliente) {
          cliente = criarClienteDocusign(configDoAmbiente(lerEnv(join(raiz, 'supabase', 'functions', '.env'))));
        }
        return cliente;
      };

      server.middlewares.use('/api/docusign', async (req, res) => {
        const enviar = (status: number, tipo: string, corpo: string | Uint8Array, extra: Record<string, string> = {}) => {
          res.writeHead(status, { 'Content-Type': tipo, 'Cache-Control': 'no-store', ...extra });
          res.end(corpo);
        };
        const enviarJson = (status: number, json: unknown) => enviar(status, 'application/json', JSON.stringify(json));

        // O servidor de desenvolvimento escuta na rede: só o próprio computador usa a assinatura.
        if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return enviarJson(403, { erro: 'Disponível apenas neste computador.' });

        try {
          const url = new URL(req.url ?? '/', 'http://localhost');
          let corpo: Record<string, unknown> = {};
          if (req.method === 'POST') {
            const partes: Buffer[] = [];
            let total = 0;
            for await (const parte of req) {
              total += (parte as Buffer).length;
              if (total > LIMITE_CORPO) return enviarJson(413, { erro: 'Arquivo grande demais.' });
              partes.push(parte as Buffer);
            }
            corpo = JSON.parse(Buffer.concat(partes).toString('utf-8') || '{}');
          }

          const r = await tratarRequisicao(
            { metodo: req.method ?? 'GET', rota: url.pathname, query: url.searchParams, corpo },
            // O cliente só é criado quando a rota precisa dele (a lista funciona sem credenciais).
            new Proxy({} as ClienteDocusign, { get: (_, nome) => (obterCliente() as never)[nome as never] }),
            loja,
          );
          if ('pdf' in r) {
            return enviar(r.status, 'application/pdf', r.pdf, { 'Content-Disposition': `attachment; filename="${r.nomeArquivo}"` });
          }
          return enviarJson(r.status, r.json);
        } catch (e) {
          return enviarJson(500, { erro: (e as Error).message });
        }
      });
    },
  };
}
