// Texto do e-mail que avisa o autor e o corretor vinculado de que a simulação
// foi aprovada ou reprovada. Sem dependências do Deno: é testado pelo Vitest.

import { escaparHtml } from './emailAprovacao.ts';

export type Decisao = 'aprovada' | 'rejeitada';

export interface DadosAvisoDecisao {
  decisao: Decisao;
  clienteNome: string;
  empreendimento: string | null;
  unidade: string | null;
  valorVenda: number | null;
  decididoPor: string | null;
  decididoEm: Date;
  motivo: string | null;
}

const moeda = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const dataHora = (d: Date) =>
  new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  }).format(d);

export function montarAssuntoDecisao(decisao: Decisao, clienteNome: string): string {
  return `${decisao === 'aprovada' ? 'Simulação aprovada' : 'Simulação reprovada'}: ${clienteNome}`;
}

/** Corpo HTML: resultado, resumo da simulação, motivo (se reprovada) e link. */
export function montarCorpoDecisao(d: DadosAvisoDecisao, linkRegistros: string): string {
  const aprovada = d.decisao === 'aprovada';
  const linhas: [string, string][] = [
    ['Cliente', d.clienteNome],
    ['Empreendimento', d.empreendimento ?? '—'],
    ['Unidade', d.unidade ?? '—'],
    ['Valor de venda', d.valorVenda != null ? moeda(d.valorVenda) : '—'],
    [aprovada ? 'Aprovada por' : 'Reprovada por', d.decididoPor ?? '—'],
    ['Data', dataHora(d.decididoEm)],
  ];
  if (!aprovada) linhas.push(['Motivo', d.motivo?.trim() || 'Não informado']);

  const tabela = linhas
    .map(([rotulo, valor]) =>
      `<tr><td style="padding:6px 12px 6px 0;color:#64748b;vertical-align:top;">${escaparHtml(rotulo)}</td>` +
      `<td style="padding:6px 0;font-weight:600;">${escaparHtml(valor)}</td></tr>`)
    .join('');
  const abertura = aprovada
    ? 'Sua simulação foi aprovada. O PDF oficial já pode ser baixado em Meus registros.'
    : 'Sua simulação foi reprovada. Veja o motivo abaixo, ajuste e envie novamente.';
  const cor = aprovada ? '#0b7a55' : '#b42323';

  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
<p style="font-size:16px;font-weight:700;color:${cor};">${escaparHtml(aprovada ? 'Simulação aprovada' : 'Simulação reprovada')}</p>
<p>${escaparHtml(abertura)}</p>
<table style="border-collapse:collapse;font-size:14px;">${tabela}</table>
<p style="margin:24px 0;">
  <a href="${escaparHtml(linkRegistros)}" style="background:#1a2b57;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">Abrir Meus registros</a>
</p>
<p style="font-size:12px;color:#64748b;">Este aviso foi enviado automaticamente pelo Simulador Domma.</p>
</body></html>`;
}
