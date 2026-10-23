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
  'Bloco', 'Unidade', 'Tipologia', 'Área priv.', 'Área comum', 'Área total', 'Vagas', 'Status',
  'Valor de Venda', 'Valor de Avaliação',
];

// As colunas de área levam a unidade no cabeçalho (2ª linha) em vez de em cada
// célula, para os números caberem nas colunas estreitas.
const CABECALHO_PDF = COLUNAS_TABELA.map((c) => (c.startsWith('Área') ? `${c}\n(m²)` : c));

/**
 * Linhas da Tabela de Valores, na ordem recebida (a mesma lista filtrada que a
 * tela mostra). Dado ausente sai como "—" — a unidade nunca é omitida.
 */
export function linhasDaTabela(lista: UnidadeCompleta[]): string[][] {
  return lista.map((u) => [
    u.bloco,
    u.unidade,
    u.tipologia ?? '—',
    fmtNumero(u.areaPrivativa),
    fmtNumero(u.areaComum),
    fmtNumero(u.areaTotal),
    u.vagas ?? '—',
    STATUS_LABEL[u.status] ?? '—',
    fmtCurrency(u.valorVenda),
    fmtCurrency(u.valorAvaliacao),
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
    head: [CABECALHO_PDF],
    body: corpo,
    theme: 'plain',
    showHead: 'everyPage',
    styles: {
      font: 'PoppinsR',
      fontSize: 6.2,
      cellPadding: { top: 5, bottom: 4.5, left: 2, right: 2 },
      textColor: TEXT,
      lineColor: BORDER,
      lineWidth: 0.57,
      valign: 'middle',
    },
    headStyles: {
      font: 'PoppinsS',
      fontStyle: 'normal',
      fontSize: 5.5,
      fillColor: NAVY,
      textColor: WHITE,
      halign: 'center',
    },
    bodyStyles: { fillColor: WHITE },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      // 445pt no total: a largura útil do cartão em retrato.
      0: { cellWidth: 38, halign: 'center' },
      1: { cellWidth: 34, halign: 'center' },
      2: { cellWidth: 52, halign: 'center' },
      3: { cellWidth: 38, halign: 'right' },
      4: { cellWidth: 38, halign: 'right' },
      5: { cellWidth: 38, halign: 'right' },
      6: { cellWidth: 40, halign: 'center' },
      7: { cellWidth: 50, halign: 'center' },
      8: { cellWidth: 60, halign: 'right' },
      9: { cellWidth: 57, halign: 'right' },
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
