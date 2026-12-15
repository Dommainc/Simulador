import { supabase } from '@/integrations/supabase/client';
import type { AssinaturaSimulacao } from '@/lib/assinatura';

/**
 * Cliente da API de assinatura (DocuSign).
 *
 *  - Em desenvolvimento: API local do servidor do Vite (dev/docusignLocal.ts), contra o
 *    sandbox do DocuSign.
 *  - Em produção: a função `docusign` do Supabase (envio, status, anulação e download) e a
 *    tabela `assinaturas_simulacao` (andamento). Só aparece na tela com VITE_ASSINATURA=ligada
 *    no build; sem isso a assinatura continua escondida, mesmo com a função publicada.
 */
const emDesenvolvimento: boolean = !!import.meta.env.DEV;
export const assinaturaDisponivel: boolean = emDesenvolvimento || import.meta.env.VITE_ASSINATURA === 'ligada';

const BASE = '/api/docusign';

async function mensagemDeErro(res: Response, padrao: string): Promise<string> {
  try {
    return ((await res.json()) as { erro?: string }).erro ?? padrao;
  } catch {
    return padrao; // resposta sem JSON
  }
}

// ---------------------------------------------------------------- desenvolvimento (local)

async function chamarLocal<T>(caminho: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${caminho}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(await mensagemDeErro(res, `Falha na assinatura (HTTP ${res.status}).`));
  return (await res.json()) as T;
}

// ---------------------------------------------------------------- produção (função do Supabase)

type Acao = 'enviar' | 'atualizar' | 'anular' | 'baixar';

/** Chama a função `docusign`. O erro da função traz { erro } no corpo da resposta. */
async function chamarFuncao<T>(acao: Acao, corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('docusign', { body: { acao, ...corpo } });
  if (error) {
    const resposta = (error as { context?: Response }).context;
    const padrao = 'Falha na assinatura. Tente de novo.';
    throw new Error(resposta && typeof resposta.json === 'function' ? await mensagemDeErro(resposta, padrao) : padrao);
  }
  return data as T;
}

interface LinhaAssinatura {
  simulacao_id: string;
  envelope_id: string;
  status: AssinaturaSimulacao['status'];
  signatarios: AssinaturaSimulacao['signatarios'];
  enviado_em: string;
}

/** Último envio de cada simulação (os anteriores ficam só como histórico no banco). */
export function ultimaPorSimulacao(linhas: LinhaAssinatura[]): Record<string, AssinaturaSimulacao> {
  const resultado: Record<string, AssinaturaSimulacao> = {};
  const ordenadas = [...linhas].sort((a, b) => a.enviado_em.localeCompare(b.enviado_em));
  for (const l of ordenadas) {
    resultado[l.simulacao_id] = {
      envelopeId: l.envelope_id,
      status: l.status,
      signatarios: l.signatarios ?? [],
      enviadoEm: l.enviado_em,
    };
  }
  return resultado;
}

async function listarDoBanco(): Promise<Record<string, AssinaturaSimulacao>> {
  // A tabela é nova e ainda não consta nos tipos gerados.
  const { data, error } = await (supabase as unknown as {
    from: (t: string) => {
      select: (c: string) => Promise<{ data: LinhaAssinatura[] | null; error: { message: string } | null }>;
    };
  })
    .from('assinaturas_simulacao')
    .select('simulacao_id, envelope_id, status, signatarios, enviado_em');
  if (error) throw new Error(error.message);
  return ultimaPorSimulacao(data ?? []);
}

// ---------------------------------------------------------------- API usada pela tela

export interface DadosEnvioAssinatura {
  simulacaoId: string;
  pdfBase64: string;
  nomeArquivo: string;
  assunto: string;
  corpo: string;
  signatarios: { nome: string; email: string }[];
  marcadoresAssinatura: string[];
  marcadoresTermo: string[];
}

export const listarAssinaturas = (): Promise<Record<string, AssinaturaSimulacao>> =>
  emDesenvolvimento ? chamarLocal('/lista') : listarDoBanco();

/**
 * Em produção, o servidor só aproveita o PDF: quem assina, o e-mail de cada um, o assunto e o
 * texto do e-mail saem da simulação gravada, não desta chamada.
 */
export const enviarParaAssinatura = (dados: DadosEnvioAssinatura): Promise<AssinaturaSimulacao> =>
  emDesenvolvimento
    ? chamarLocal('/enviar', { method: 'POST', body: JSON.stringify(dados) })
    : chamarFuncao('enviar', {
        simulacaoId: dados.simulacaoId,
        pdfBase64: dados.pdfBase64,
        nomeArquivo: dados.nomeArquivo,
      });

export const atualizarAssinatura = (simulacaoId: string): Promise<AssinaturaSimulacao> =>
  emDesenvolvimento
    ? chamarLocal('/atualizar', { method: 'POST', body: JSON.stringify({ simulacaoId }) })
    : chamarFuncao('atualizar', { simulacaoId });

export const anularAssinatura = (simulacaoId: string): Promise<AssinaturaSimulacao> =>
  emDesenvolvimento
    ? chamarLocal('/anular', { method: 'POST', body: JSON.stringify({ simulacaoId }) })
    : chamarFuncao('anular', { simulacaoId });

async function obterPdfAssinado(simulacaoId: string): Promise<Blob> {
  if (emDesenvolvimento) {
    const res = await fetch(`${BASE}/baixar?simulacaoId=${encodeURIComponent(simulacaoId)}`);
    if (!res.ok) throw new Error(await mensagemDeErro(res, 'Não foi possível baixar o PDF assinado.'));
    return res.blob();
  }
  const dados = await chamarFuncao<Blob | ArrayBuffer>('baixar', { simulacaoId });
  return dados instanceof Blob ? dados : new Blob([dados], { type: 'application/pdf' });
}

/** Baixa o PDF assinado (só existe quando todos assinaram). */
export async function baixarPdfAssinado(simulacaoId: string, nomeCliente: string): Promise<void> {
  const url = URL.createObjectURL(await obterPdfAssinado(simulacaoId));
  const a = document.createElement('a');
  a.href = url;
  a.download = `intencao_assinada_${nomeCliente.replace(/\s+/g, '_') || 'cliente'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
