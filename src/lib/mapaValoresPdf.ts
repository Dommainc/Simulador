import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { STATUS_LABEL, type UnidadeStatus } from '@/types/mapa';
import { totaisPorStatus, type UnidadeCompleta } from '@/lib/mapaTabela';
import {
  NAVY, GRAY, TEXT, WHITE, ZEBRA, BORDER, SUB_COVER,
  PW, PH, CARD_X, CARD_W, CONTENT_BOTTOM,
  carregarAssetsPdf, registerFonts, pageChrome, fillRR, txt, fit, sectionTitle, cardTitle, addFooter,
} from '@/lib/pdfGenerator';

const fmtCurrency = (v: number | null): string => {
  if (v == null) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
};

const fmtNumero = (v: number | null, sufixo = ''): string => {
  if (v == null) return '—';
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${sufixo}`;
};

export const COLUNAS_TABELA = [
  'Bloco', 'Unidade', 'Pavimento', 'Tipologia', 'Área priv.', 'Vaga', 'Status',
  'Valor de Venda', 'Valor de Avaliação', 'Valor do m²',
];

/**
 * Linhas da Tabela de Valores, na ordem recebida (a mesma lista filtrada que a
 * tela mostra). Dado ausente sai como "—" — a unidade nunca é omitida.
 */
export function linhasDaTabela(lista: UnidadeCompleta[]): string[][] {
  return lista.map((u) => [
    u.bloco,
    u.unidade,
    u.pavimento ?? '—',
    u.tipologia ?? '—',
    fmtNumero(u.areaPrivativa, ' m²'),
    u.vagas == null ? '—' : String(u.vagas),
    STATUS_LABEL[u.status] ?? '—',
    fmtCurrency(u.valorVenda),
    fmtCurrency(u.valorAvaliacao),
    fmtCurrency(u.valorM2 != null ? Math.round(u.valorM2 * 100) / 100 : null),
  ]);
}

/** Resumo do topo: totais por status (só os que têm unidades). */
export function resumoPorStatus(lista: UnidadeCompleta[]): string {
  const t = totaisPorStatus(lista);
  const ordem: UnidadeStatus[] = ['disponivel', 'reservada', 'vendida', 'bloqueada', 'em_processo', 'desconhecido'];
  const partes = ordem.filter((s) => t[s] > 0).map((s) => `${STATUS_LABEL[s]}: ${t[s]}`);
  return partes.length ? partes.join('  ·  ') : 'Nenhuma unidade';
}

/**
 * PDF da tabela de valores de um empreendimento, no mesmo layout do PDF da
 * simulação: capa com faixa azul e título, cartão branco, cabeçalho e rodapé em
 * degradê, fonte Poppins e tabela com cabeçalho navy e linhas zebradas.
 */
export async function exportMapaValoresPdf(
  empNome: string,
  lista: UnidadeCompleta[],
): Promise<void> {
  const corpo = linhasDaTabela(lista);
  const resumo = resumoPorStatus(lista);

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const assets = await carregarAssetsPdf();
  await registerFonts(doc);

  // Data de emissão no fuso de Brasília, a mesma do PDF da simulação.
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const dataDoArquivo = hoje.split('/').reverse().join('-');
  const contagem = `${corpo.length} unidade(s)`;

  // O fundo, o cabeçalho e o cartão de cada página são desenhados ANTES do
  // conteúdo da tabela (willDrawPage), senão cobririam as linhas.
  const primeiraPagina = () => {
    pageChrome(doc, assets, 216);
    txt(doc, 'b', 38.7, WHITE, 'Tabela', 39, 102);
    txt(doc, 'b', 38.7, WHITE, 'de valores', 39, 142);
    const sub = fit(doc, 'r', 12, empNome, 440);
    txt(doc, 'r', sub.size, SUB_COVER, sub.s, 39, 165);
    txt(doc, 'r', 10, WHITE, `Data: ${hoje}`, 553, 82, 'right');

    fillRR(doc, 62, 189, 470, 563, 5.4, WHITE);
    cardTitle(doc, 'Valores por unidade', 75, 213);
    txt(doc, 'r', 8, GRAY, contagem, 520, 213, 'right');
    // Resumo: totais por status.
    const r = fit(doc, 'r', 8, resumo, 445);
    txt(doc, 'r', r.size, TEXT, r.s, 75, 232);
  };

  const paginaInterna = () => {
    pageChrome(doc, assets, 72);
    fillRR(doc, CARD_X, 99, CARD_W, 653, 6, WHITE);
    sectionTitle(doc, 'Tabela de Valores', 74, 127);
    txt(doc, 'r', 8, GRAY, contagem, 520, 127, 'right');
  };

  autoTable(doc, {
    startY: 256,
    // Páginas seguintes recomeçam logo abaixo do título da seção (145), como a
    // tabela de fluxo da simulação.
    margin: { top: 145, bottom: PH - CONTENT_BOTTOM, left: 75, right: PW - 520 },
    head: [COLUNAS_TABELA],
    body: corpo,
    theme: 'plain',
    showHead: 'everyPage',
    styles: {
      font: 'PoppinsR',
      fontSize: 6.8,
      cellPadding: { top: 5, bottom: 4.5, left: 2.5, right: 2.5 },
      textColor: TEXT,
      lineColor: BORDER,
      lineWidth: 0.57,
      valign: 'middle',
    },
    headStyles: {
      font: 'PoppinsS',
      fontStyle: 'normal',
      fontSize: 6,
      fillColor: NAVY,
      textColor: WHITE,
      halign: 'center',
    },
    bodyStyles: { fillColor: WHITE },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      // 445pt no total: a largura útil do cartão em retrato.
      0: { cellWidth: 40, halign: 'center' },
      1: { cellWidth: 32, halign: 'center' },
      2: { cellWidth: 40, halign: 'center' },
      3: { cellWidth: 46, halign: 'center' },
      4: { cellWidth: 40, halign: 'right' },
      5: { cellWidth: 22, halign: 'center' },
      6: { cellWidth: 47, halign: 'center' },
      7: { cellWidth: 61, halign: 'right' },
      8: { cellWidth: 61, halign: 'right' },
      9: { cellWidth: 56, halign: 'right' },
    },
    // columnStyles vale também para o cabeçalho; os títulos ficam centralizados.
    didParseCell: (hook) => {
      if (hook.section === 'head') hook.cell.styles.halign = 'center';
    },
    willDrawPage: (hook) => {
      if (hook.pageNumber === 1) primeiraPagina();
      else paginaInterna();
    },
  });

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    addFooter(doc, p, total);
  }

  const safeName = empNome.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  doc.save(`mapa-valores-${safeName}-${dataDoArquivo}.pdf`);
}
