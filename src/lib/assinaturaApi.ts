import type { AssinaturaSimulacao } from '@/lib/assinatura';

/**
 * Cliente da API de assinatura. Por enquanto só existe a API LOCAL do servidor de
 * desenvolvimento (dev/docusignLocal.ts), contra o sandbox do DocuSign. Fora do
 * desenvolvimento a assinatura não aparece na tela: nada disto vai para produção até
 * a função do Supabase ser publicada.
 */
export const assinaturaDisponivel: boolean = import.meta.env.DEV;

const BASE = '/api/docusign';

async function chamar<T>(caminho: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${caminho}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let mensagem = `Falha na assinatura (HTTP ${res.status}).`;
    try {
      mensagem = ((await res.json()) as { erro?: string }).erro ?? mensagem;
    } catch {
      // resposta sem JSON
    }
    throw new Error(mensagem);
  }
  return (await res.json()) as T;
}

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
  chamar('/lista');

export const enviarParaAssinatura = (dados: DadosEnvioAssinatura): Promise<AssinaturaSimulacao> =>
  chamar('/enviar', { method: 'POST', body: JSON.stringify(dados) });

export const atualizarAssinatura = (simulacaoId: string): Promise<AssinaturaSimulacao> =>
  chamar('/atualizar', { method: 'POST', body: JSON.stringify({ simulacaoId }) });

export const anularAssinatura = (simulacaoId: string): Promise<AssinaturaSimulacao> =>
  chamar('/anular', { method: 'POST', body: JSON.stringify({ simulacaoId }) });

/** Baixa o PDF assinado (só existe quando todos assinaram). */
export async function baixarPdfAssinado(simulacaoId: string, nomeCliente: string): Promise<void> {
  const res = await fetch(`${BASE}/baixar?simulacaoId=${encodeURIComponent(simulacaoId)}`);
  if (!res.ok) {
    let mensagem = 'Não foi possível baixar o PDF assinado.';
    try {
      mensagem = ((await res.json()) as { erro?: string }).erro ?? mensagem;
    } catch {
      // resposta sem JSON
    }
    throw new Error(mensagem);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `intencao_assinada_${nomeCliente.replace(/\s+/g, '_') || 'cliente'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
