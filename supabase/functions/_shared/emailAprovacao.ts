// Texto do e-mail de aviso de simulação enviada para aprovação.
// Sem dependências do Deno: é testado pelo Vitest.

export interface DadosAvisoAprovacao {
  corretorNome: string;
  clienteNome: string;
  empreendimento: string | null;
  unidade: string | null;
  valorVenda: number | null;
  rendaFamiliar: number;
  enviadoEm: Date;
}

export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const moeda = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

const dataHora = (d: Date) =>
  new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
  }).format(d);

export function montarAssuntoAprovacao(clienteNome: string, reenvio: boolean): string {
  const prefixo = reenvio ? 'Reenvio para aprovação' : 'Simulação para aprovação';
  return `${prefixo}: ${clienteNome}`;
}

/** Corpo HTML: resumo da simulação e o botão para abrir a tela de Aprovações. */
export function montarCorpoAprovacao(d: DadosAvisoAprovacao, linkAprovacoes: string, reenvio: boolean): string {
  const linhas: [string, string][] = [
    ['Corretor', d.corretorNome],
    ['Cliente', d.clienteNome],
    ['Empreendimento', d.empreendimento ?? '—'],
    ['Unidade', d.unidade ?? '—'],
    ['Valor de venda', d.valorVenda != null ? moeda(d.valorVenda) : '—'],
    ['Renda familiar', d.rendaFamiliar > 0 ? moeda(d.rendaFamiliar) : '—'],
    ['Enviado em', dataHora(d.enviadoEm)],
  ];
  const tabela = linhas
    .map(([rotulo, valor]) =>
      `<tr><td style="padding:6px 12px 6px 0;color:#64748b;">${escaparHtml(rotulo)}</td>` +
      `<td style="padding:6px 0;font-weight:600;">${escaparHtml(valor)}</td></tr>`)
    .join('');
  const abertura = reenvio
    ? 'Uma simulação voltou para aprovação depois de ser corrigida.'
    : 'Uma nova simulação foi enviada para aprovação.';
  return `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
<p>${escaparHtml(abertura)}</p>
<table style="border-collapse:collapse;font-size:14px;">${tabela}</table>
<p style="margin:24px 0;">
  <a href="${escaparHtml(linkAprovacoes)}" style="background:#1a2b57;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">Analisar</a>
</p>
<p style="font-size:12px;color:#64748b;">Este aviso foi enviado automaticamente pelo Simulador Domma. O fluxo de pagamento completo está no sistema.</p>
</body></html>`;
}
