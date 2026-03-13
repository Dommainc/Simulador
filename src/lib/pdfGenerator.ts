import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProSolutoFlowRow, ProSolutoSummary } from './proSolutoCalculations';
import type { Client, Property, Intermediary } from '@/types/proposal';
import { formatCurrency, formatDate, formatPercentage, formatDateFull } from './calculations';
import dommaLogo from '@/assets/simbolo-domma.png';

// === BRAND COLORS (RGB) ===
const NAVY = [30, 58, 95] as const;
const GRAPHITE = [55, 65, 81] as const;
const LIGHT_GRAY = [243, 244, 246] as const;
const MEDIUM_GRAY = [156, 163, 175] as const;
const WHITE = [255, 255, 255] as const;
const ACCENT_BLUE = [59, 130, 246] as const;
const ALERT_RED_BG = [254, 226, 226] as const;
const ALERT_RED_TEXT = [153, 27, 27] as const;

interface PdfData {
  clients: Client[];
  property: Property;
  intermediary: Intermediary;
  summary: ProSolutoSummary;
  flow: ProSolutoFlowRow[];
  simulationDate: string;
  constructionMonths: number;
  entryTermMonths: number;
  monthlyIncomeCeiling?: number;
  commitmentPercentage?: number;
  totalFamilyIncome?: number;
  hasResidualBalance?: boolean;
  residualBalance?: number;
  hasGuarantor?: boolean;
  guarantorName?: string;
  guarantorEmail?: string;
  modalidade?: string;
  simulationId?: string;
  bank?: string;
  amortizationSystem?: string;
  approvalObservation?: string;
}

// === PAGE UTILITIES ===

function addHeader(doc: jsPDF, pageWidth: number, isFirstPage = false) {
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 3, 'F');
  if (isFirstPage) {
    try {
      const logoWidth = 30;
      const logoHeight = 18;
      const logoX = (pageWidth - logoWidth) / 2;
      doc.addImage(dommaLogo, 'PNG', logoX, 5, logoWidth, logoHeight);
    } catch { /* logo unavailable */ }
    doc.setDrawColor(...MEDIUM_GRAY);
    doc.setLineWidth(0.3);
    doc.line(14, 24, pageWidth - 14, 24);
  } else {
    doc.setDrawColor(...MEDIUM_GRAY);
    doc.setLineWidth(0.3);
    doc.line(14, 8, pageWidth - 14, 8);
  }
}

function addFooter(doc: jsPDF, pageWidth: number, pageNumber: number, totalPages: number, data: PdfData) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const y = pageHeight - 12;

  doc.setDrawColor(...MEDIUM_GRAY);
  doc.setLineWidth(0.2);
  doc.line(14, y - 3, pageWidth - 14, y - 3);

  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...MEDIUM_GRAY);

  // Left: disclaimer + generation timestamp (fix UTC-3 timezone)
  const generatedAt = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  doc.text(
    `Gerado em: ${generatedAt}${data.simulationId ? '  |  ID: ' + data.simulationId.substring(0, 8) : ''}`,
    14, y - 0.5
  );
  doc.text(
    'Este documento não possui validade contratual. Os valores são estimativos e podem variar.',
    14, y + 3
  );
  doc.text(
    `Página ${pageNumber} de ${totalPages}`,
    pageWidth - 14, y + 3,
    { align: 'right' }
  );

  doc.setTextColor(0, 0, 0);
}

function sectionTitle(doc: jsPDF, text: string, y: number): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(text, 14, y);
  doc.setDrawColor(...ACCENT_BLUE);
  doc.setLineWidth(0.6);
  doc.line(14, y + 1.5, 14 + doc.getTextWidth(text), y + 1.5);
  doc.setTextColor(0, 0, 0);
  return y + 8;
}

function labelValue(doc: jsPDF, label: string, value: string, x: number, y: number) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MEDIUM_GRAY);
  doc.text(label, x, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...GRAPHITE);
  doc.text(value, x, y + 4.5);
  doc.setTextColor(0, 0, 0);
}

function drawCard(doc: jsPDF, x: number, y: number, w: number, h: number, fill?: readonly [number, number, number]) {
  if (fill) {
    doc.setFillColor(...fill);
    doc.roundedRect(x, y, w, h, 2, 2, 'F');
  }
  doc.setDrawColor(220, 220, 220);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 2, 2, 'S');
}

/** Check if we need a new page, and if so, add one */
function ensureSpace(doc: jsPDF, y: number, needed: number, pageWidth: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - 20) {
    doc.addPage();
    addHeader(doc, pageWidth);
    return 14;
  }
  return y;
}

// === MAIN EXPORT ===

export function generatePaymentFlowPdf(data: PdfData): void {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - 28;
  const colHalf = contentWidth / 2;
  const colThird = contentWidth / 3;

  // --- PAGE 1: Header + Client/Property + Summary ---
  addHeader(doc, pageWidth, true);

  // Simulation meta info
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MEDIUM_GRAY);
  doc.text(`Data: ${formatDate(data.simulationDate)}`, pageWidth - 14, 12, { align: 'right' });
  doc.text(`Validade: 30 dias`, pageWidth - 14, 16.5, { align: 'right' });
  doc.setTextColor(0, 0, 0);

  // Document title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...NAVY);
  doc.text('Proposta', pageWidth / 2, 34, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MEDIUM_GRAY);
  doc.text('Simulação de Fluxo de Pagamento', pageWidth / 2, 39.5, { align: 'center' });
  doc.setTextColor(0, 0, 0);

  let y = 50;

  // =============================
  // SECTION 1: DADOS DO PROPONENTE
  // =============================
  const mainClient = data.clients.find(c => c.isMainProponent) || data.clients[0];

  if (mainClient) {
    y = sectionTitle(doc, 'Dados do Cliente Principal', y);
    const cardH = 42;
    drawCard(doc, 14, y - 2, contentWidth, cardH);

    // Row 1: Nome, CPF, RG
    labelValue(doc, 'Nome Completo', mainClient.full_name, 18, y + 2);
    labelValue(doc, 'CPF', mainClient.cpf || '—', 18 + colThird, y + 2);
    labelValue(doc, 'RG', mainClient.rg || '—', 18 + colThird * 2, y + 2);

    // Row 2: Telefone, E-mail, Profissão
    labelValue(doc, 'Telefone', mainClient.phone || '—', 18, y + 12);
    labelValue(doc, 'E-mail', mainClient.email || '—', 18 + colThird, y + 12);
    labelValue(doc, 'Profissão', mainClient.profissao || '—', 18 + colThird * 2, y + 12);

    // Row 3: Estado Civil, Renda, Endereço
    labelValue(doc, 'Estado Civil', mainClient.estado_civil || '—', 18, y + 22);
    labelValue(doc, 'Renda Mensal', formatCurrency(mainClient.monthly_income), 18 + colThird, y + 22);
    if (mainClient.address) {
      labelValue(doc, 'Endereço', mainClient.address, 18 + colThird * 2, y + 22);
    }

    // Row 4: Nascimento, CEP
    if (mainClient.birth_date) {
      labelValue(doc, 'Nascimento', formatDate(mainClient.birth_date), 18, y + 32);
    }
    if (mainClient.cep) {
      labelValue(doc, 'CEP', mainClient.cep, 18 + colThird, y + 32);
    }

    y += cardH + 6;
  }

  // ===================================
  // SECTION 2: DADOS DO CO-PROPONENTE
  // ===================================
  if (data.clients.length > 1) {
    const secondClient = data.clients.find(c => !c.isMainProponent) || data.clients[1];
    if (secondClient) {
      const vinculoLabel = secondClient.vinculo || 'Segundo Proponente';
      y = ensureSpace(doc, y, 48, pageWidth);
      y = sectionTitle(doc, `Dados do Associado (${vinculoLabel})`, y);

      const cardH = 32;
      drawCard(doc, 14, y - 2, contentWidth, cardH);

      // Row 1: Nome, CPF, RG
      labelValue(doc, 'Nome Completo', secondClient.full_name, 18, y + 2);
      labelValue(doc, 'CPF', secondClient.cpf || '—', 18 + colThird, y + 2);
      labelValue(doc, 'RG', secondClient.rg || '—', 18 + colThird * 2, y + 2);

      // Row 2: Telefone, E-mail, Profissão
      labelValue(doc, 'Telefone', secondClient.phone || '—', 18, y + 12);
      labelValue(doc, 'E-mail', secondClient.email || '—', 18 + colThird, y + 12);
      labelValue(doc, 'Profissão', secondClient.profissao || '—', 18 + colThird * 2, y + 12);

      // Row 3: Estado Civil, Renda, CEP
      labelValue(doc, 'Estado Civil', secondClient.estado_civil || '—', 18, y + 22);
      labelValue(doc, 'Renda Mensal', formatCurrency(secondClient.monthly_income), 18 + colThird, y + 22);
      labelValue(doc, 'CEP', secondClient.cep || '—', 18 + colThird * 2, y + 22);

      y += cardH + 6;
    }
  }

  // ====================================
  // SECTION 3: FIADOR (immediately after associates)
  // ====================================
  if (data.hasGuarantor && (data.guarantorName || data.guarantorEmail)) {
    y = ensureSpace(doc, y, 24, pageWidth);
    y = sectionTitle(doc, 'Dados do Fiador', y);
    drawCard(doc, 14, y - 2, contentWidth, 12);
    labelValue(doc, 'Nome', data.guarantorName || '—', 18, y + 2);
    labelValue(doc, 'E-mail', data.guarantorEmail || '—', 18 + colHalf, y + 2);
    y += 18;
  }

  // ====================================
  // SECTION 4: MODALIDADE
  // ====================================
  y = ensureSpace(doc, y, 20, pageWidth);
  if (data.modalidade) {
    drawCard(doc, 14, y - 2, contentWidth, 12, NAVY as any);
    doc.setTextColor(...WHITE);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Modalidade de Venda', 20, y + 5);
    doc.text(data.modalidade, pageWidth - 20, y + 5, { align: 'right' });
    doc.setTextColor(0, 0, 0);
    y += 16;
  }

  y += 2;

  // === PROPERTY DATA ===
  y = ensureSpace(doc, y, 24, pageWidth);
  y = sectionTitle(doc, 'Dados do Imóvel', y);
  drawCard(doc, 14, y - 2, contentWidth, 12);
  labelValue(doc, 'Empreendimento', data.property.empreendimento_name || '—', 18, y + 2);
  if (data.property.block && data.property.unit) {
    labelValue(doc, 'Bloco / Unidade', `${data.property.block} / ${data.property.unit}`, 18 + colHalf, y + 2);
  }
  y += 18;

  // === INCOME COMMITMENT ===
  if (data.monthlyIncomeCeiling && data.commitmentPercentage) {
    y = ensureSpace(doc, y, 24, pageWidth);
    y = sectionTitle(doc, 'Limites de Comprometimento', y);
    drawCard(doc, 14, y - 2, contentWidth, 12);
    if (data.totalFamilyIncome) {
      labelValue(doc, 'Renda Familiar', formatCurrency(data.totalFamilyIncome), 18, y + 2);
    }
    labelValue(doc, 'Comprometimento', `${data.commitmentPercentage}% da renda`, 18 + colThird, y + 2);
    labelValue(doc, 'Teto Mensal Ideal', formatCurrency(data.monthlyIncomeCeiling), 18 + colThird * 2, y + 2);
    y += 18;
  }

  // === FINANCIAL SUMMARY ===
  y = ensureSpace(doc, y, 70, pageWidth);
  y = sectionTitle(doc, 'Resumo Financeiro', y);

  const summaryRows: string[][] = [];
  
  // Add bank info if available
  if (data.bank) {
    summaryRows.push(['Banco', data.bank]);
  }
  if (data.amortizationSystem) {
    summaryRows.push(['Sistema de Amortização', data.amortizationSystem]);
  }
  
  summaryRows.push(
    ['Valor de Venda', formatCurrency(data.summary.saleValue)],
    ['Financiamento', formatCurrency(data.summary.financedValue)],
    ['Subsídio', formatCurrency(data.summary.subsidy)],
    ['FGTS', formatCurrency(data.summary.fgts)],
    ['Desconto', formatCurrency(data.summary.discount)],
    ['Entrada (Ato)', formatCurrency(data.summary.entryAto || 0)],
    ['Documentação (5%)', formatCurrency(data.summary.documentationCost)],
  );

  drawCard(doc, 14, y - 2, contentWidth, summaryRows.length * 6 + 6);
  doc.setFontSize(9);
  for (let i = 0; i < summaryRows.length; i++) {
    const rowY = y + 2 + i * 6;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...GRAPHITE);
    doc.text(summaryRows[i][0], 18, rowY);
    doc.setFont('helvetica', 'bold');
    doc.text(summaryRows[i][1], pageWidth - 18, rowY, { align: 'right' });
  }
  doc.setTextColor(0, 0, 0);
  y += summaryRows.length * 6 + 8;

  // Residual balance warning
  if (data.hasResidualBalance && data.residualBalance) {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...ALERT_RED_TEXT);
    doc.text(`⚠ Saldo Residual: ${formatCurrency(data.residualBalance)}`, 18, y);
    doc.setTextColor(0, 0, 0);
    y += 6;
  }

  // PRÓ-SOLUTO REAL highlight
  drawCard(doc, 14, y - 2, contentWidth, 14, NAVY as any);
  doc.setTextColor(...WHITE);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('PRÓ-SOLUTO REAL', 20, y + 6);
  doc.setFontSize(12);
  doc.text(formatCurrency(data.summary.proSolutoReal), pageWidth - 20, y + 6, { align: 'right' });
  doc.setTextColor(0, 0, 0);
  y += 20;

  // Simulation parameters line
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...GRAPHITE);
  doc.text(`Prazo Pró-Soluto: ${data.entryTermMonths} meses  |  Prazo da Obra: ${data.constructionMonths} meses`, 14, y);
  doc.setTextColor(0, 0, 0);

  // --- PAGE 2+: Payment Flow Table ---
  doc.addPage();
  addHeader(doc, pageWidth);
  y = 14;
  y = sectionTitle(doc, 'Fluxo de Pagamento Mês a Mês', y);

  const tableBody: (string | { content: string; styles?: any })[][] = [];
  let lastYear = '';

  for (const row of data.flow) {
    const dateObj = new Date(row.date + 'T12:00:00');
    const yearStr = dateObj.getFullYear().toString();
    const dateDisplay = formatDateFull(row.date);

    if (yearStr !== lastYear) {
      lastYear = yearStr;
      tableBody.push([
        { content: `— ${yearStr} —`, styles: { fontStyle: 'bold', fillColor: [229, 231, 235], textColor: [...NAVY], colSpan: 6, halign: 'center' } } as any,
        '', '', '', '', '',
      ]);
    }

    tableBody.push([
      row.month.toString(),
      dateDisplay,
      row.proSolutoPayment > 0 ? formatCurrency(Math.round(row.proSolutoPayment * 100) / 100) : '—',
      row.constructionFee > 0 ? formatCurrency(Math.round(row.constructionFee * 100) / 100) : '—',
      formatCurrency(Math.round(row.total * 100) / 100),
      row.notes || '',
    ]);
  }

  autoTable(doc, {
    startY: y,
    head: [['Mês', 'Data', 'Pró-Soluto', 'Previsão de Taxa de Obra', 'Total Comprometido', 'Obs.']],
    body: tableBody,
    theme: 'plain',
    styles: {
      fontSize: 8,
      cellPadding: { top: 2, bottom: 2, left: 2, right: 2 },
      lineColor: [229, 231, 235],
      lineWidth: 0.2,
      textColor: [...GRAPHITE],
      font: 'helvetica',
    },
    headStyles: {
      fillColor: [...NAVY],
      textColor: [...WHITE],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      1: { halign: 'left', cellWidth: 28 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 32 },
      4: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
      5: { halign: 'left', cellWidth: 'auto', fontSize: 7 },
    },
    alternateRowStyles: {
      fillColor: [...LIGHT_GRAY],
    },
    margin: { left: 14, right: 14 },
    rowPageBreak: 'avoid',
    didParseCell(hookData) {
      if (hookData.row.section === 'body' && hookData.row.raw) {
        const rawFirst = hookData.row.raw[0];
        if (typeof rawFirst === 'object') return;
        const flowIndex = data.flow.findIndex(r => r.month.toString() === rawFirst);
        if (flowIndex >= 0 && data.flow[flowIndex]?.isConstructionFeeOverLimit) {
          hookData.cell.styles.fillColor = [...ALERT_RED_BG];
          hookData.cell.styles.textColor = [...ALERT_RED_TEXT];
        }
      }
    },
    didDrawPage() {
      addHeader(doc, pageWidth);
    },
  });

  // Footnote after table
  const afterTableY = (doc as any).lastAutoTable.finalY + 4;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...MEDIUM_GRAY);
  const footnote = 'A Taxa de Obra é um valor estimado baseado na evolução física da obra e na liberação de recursos pelo banco, podendo sofrer variações conforme o índice de correção (TR/IPCA) e o ritmo da construção.';
  doc.text(footnote, 14, afterTableY, { maxWidth: contentWidth });
  doc.setTextColor(0, 0, 0);

  // === OBSERVAÇÕES JURÍDICAS ===
  let obsY = afterTableY + 14;
  obsY = renderLegalObservations(doc, obsY, pageWidth, contentWidth);

  // === SIGNATURE PAGE ===
  const finalTableY = obsY;

  // Calculate clause height
  const clauseText = getApprovalClauseText(data.approvalObservation);
  const clauseHeight = clauseText ? 60 : 0;

  const signatureBlockHeight = getSignatureBlockHeight(data);
  const needsNewPage = finalTableY + signatureBlockHeight + clauseHeight + 40 > pageHeight;

  if (needsNewPage) {
    doc.addPage();
    addHeader(doc, pageWidth);
  }

  let sigY = needsNewPage ? 36 : finalTableY + 16;

  // === DYNAMIC CLAUSE (Declaração de Ciência) ===
  if (clauseText) {
    sigY = ensureSpace(doc, sigY, 55, pageWidth);

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text('Declaração de Ciência do Cliente', 14, sigY);
    sigY += 6;

    // Bordered box with clause text
    doc.setDrawColor(...MEDIUM_GRAY);
    doc.setLineWidth(0.3);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRAPHITE);

    const textLines = doc.splitTextToSize(clauseText, contentWidth - 12);
    const boxHeight = textLines.length * 3.5 + 8;

    doc.roundedRect(14, sigY - 2, contentWidth, boxHeight, 1.5, 1.5, 'S');
    doc.text(textLines, 20, sigY + 4);
    doc.setTextColor(0, 0, 0);
    sigY += boxHeight + 8;
  }

  // Disclaimer
  doc.setFontSize(8);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...MEDIUM_GRAY);
  doc.text('Declaro que tomei ciência das condições apresentadas neste documento.', pageWidth / 2, sigY, { align: 'center' });
  doc.text('Este documento não possui validade contratual.', pageWidth / 2, sigY + 5, { align: 'center' });
  doc.setTextColor(0, 0, 0);
  sigY += 18;

  // Build signature list with CVCRM/DocuSign anchor variables
  const signatures: { label: string; name: string; anchor: string }[] = [];
  if (mainClient) {
    signatures.push({
      label: 'Proponente Principal',
      name: mainClient.full_name,
      anchor: '${[[ASSINATURA_ELETRONICA][ASSINATURA_CLIENTE]]}',
    });
  }
  if (data.clients.length > 1) {
    const secondClient = data.clients.find(c => !c.isMainProponent) || data.clients[1];
    if (secondClient) {
      const vinculoLabel = secondClient.vinculo || 'Segundo Proponente';
      signatures.push({
        label: vinculoLabel,
        name: secondClient.full_name,
        anchor: '${[[ASSINATURA_ELETRONICA][1][ASSINATURA_ASSOCIADO]]}',
      });
    }
  }
  if (data.hasGuarantor && (data.guarantorName || data.guarantorEmail)) {
    signatures.push({
      label: 'Fiador',
      name: data.guarantorName || '________________________________',
      anchor: '${[[ASSINATURA_ELETRONICA][2][ASSINATURA_ASSOCIADO]]}',
    });
  }
  // Removed Domma representative signature per business requirement

  // Draw signatures in 2-column layout with electronic signature anchors
  const sigWidth = 72;
  const leftX = 25;
  const rightX = pageWidth / 2 + 15;

  for (let i = 0; i < signatures.length; i += 2) {
    // --- Left column ---
    // Electronic signature anchor (invisible text for CVCRM/DocuSign)
    doc.setFontSize(2);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(255, 255, 255);
    doc.text(signatures[i].anchor, leftX + sigWidth / 2, sigY - 4, { align: 'center' });

    doc.setDrawColor(...GRAPHITE);
    doc.setLineWidth(0.4);
    doc.line(leftX, sigY, leftX + sigWidth, sigY);
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...NAVY);
    doc.text(signatures[i].label, leftX + sigWidth / 2, sigY + 5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRAPHITE);
    doc.text(signatures[i].name, leftX + sigWidth / 2, sigY + 10, { align: 'center' });

    // --- Right column ---
    if (i + 1 < signatures.length) {
      // Electronic signature anchor (invisible text for CVCRM/DocuSign)
      doc.setFontSize(2);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(255, 255, 255);
      doc.text(signatures[i + 1].anchor, rightX + sigWidth / 2, sigY - 4, { align: 'center' });

      doc.setDrawColor(...GRAPHITE);
      doc.line(rightX, sigY, rightX + sigWidth, sigY);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...NAVY);
      doc.text(signatures[i + 1].label, rightX + sigWidth / 2, sigY + 5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...GRAPHITE);
      doc.text(signatures[i + 1].name, rightX + sigWidth / 2, sigY + 10, { align: 'center' });
    }

    sigY += 24;
  }

  // Final pass: add footers to all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    addFooter(doc, pageWidth, i, totalPages, data);
  }

  // Save (fix UTC-3 date for filename)
  const clientName = mainClient?.full_name?.replace(/\s+/g, '_') || 'cliente';
  const hoje = new Date();
  const fileDate = hoje.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/').reverse().join('-');
  const fileName = `fluxo_pagamento_${clientName}_${fileDate}.pdf`;
  doc.save(fileName);
}

function getSignatureBlockHeight(data: PdfData): number {
  let count = 1; // main proponent
  if (data.clients.length > 1) count++;
  if (data.hasGuarantor) count++;
  const rows = Math.ceil(count / 2);
  return rows * 24 + 30;
}

function getApprovalClauseText(observation?: string): string | null {
  if (!observation || observation === 'Cliente Aprovado') return null;

  const clauseMap: Record<string, string> = {
    'Cliente Condicionado – Comprometimento de Renda':
      'Declaro, para os devidos fins, que tenho plena ciência de que, após análise de crédito realizada pela Caixa Econômica Federal, foi identificado comprometimento financeiro acima dos parâmetros habituais. Ainda assim, afirmo estar ciente e de acordo com as condições pactuadas, comprometendo-me integralmente com o pagamento das parcelas de entrada e da taxa de obra nos prazos estabelecidos. Reconheço que tais obrigações são de minha exclusiva responsabilidade.',
    'Cliente Condicionado – Bacen (Dívida no Banco Central)':
      'Declaro, para os devidos fins, que tenho ciência de que, após análise de crédito realizada pela Caixa Econômica Federal, foi identificada pendência registrada junto ao Banco Central. Estou ciente de que a quitação integral dessa dívida é condição indispensável para a continuidade do processo de aquisição do imóvel. Reconheço que, na ausência de regularização, o contrato estará sujeito ao distrato, conforme as condições estabelecidas.',
    'Cliente Condicionado – Imposto de Renda Futuro':
      'Declaro, para os devidos fins, que tenho ciência de que a renda a ser utilizada para a aquisição do imóvel ainda não se encontra devidamente declarada perante a Receita Federal, caracterizando-se, no momento, como renda informal. Comprometo-me a promover a regularização fiscal por meio da devida declaração, de forma a viabilizar o prosseguimento do processo de compra. Estou ciente de que a não regularização poderá impedir a continuidade da aquisição.',
  };

  return clauseMap[observation] || null;
}

// === LEGAL OBSERVATIONS CONSTANT ===
const LEGAL_OBSERVATIONS_ITEMS = [
  'Tem plena ciência de que o presente documento possui natureza meramente preliminar e declaratória, não constituindo promessa de compra e venda, contrato definitivo ou qualquer obrigação de transferência de propriedade, a qual somente ocorrerá mediante a assinatura da Promessa de Compra e Venda ou instrumento definitivo equivalente;',
  'Reconhece que todas as condições comerciais, jurídicas e financeiras definitivas, incluindo valores, prazos, índices de correção, penalidades, hipóteses de rescisão, direitos e deveres das partes, estarão exclusivamente previstas na Promessa de Compra e Venda, a qual prevalecerá sobre qualquer informação anterior;',
  'Declara estar ciente de que os prazos informados neste momento possuem caráter estimativo e meramente previsional, podendo sofrer alterações em razão de fatores técnicos, administrativos, comerciais, legais ou de mercado, sendo que os prazos válidos e exigíveis serão aqueles expressamente previstos na Promessa de Compra e Venda;',
  'Declara ter sido informado e estar plenamente ciente da existência da taxa de obra, a qual poderá ser cobrada durante o período de construção do empreendimento, conforme previsto na legislação aplicável e no contrato definitivo;',
  'Reconhece que os valores da taxa de obra podem sofrer variações, em razão de fatores como evolução do saldo devedor, índices de atualização, cronograma físico-financeiro da obra e condições do financiamento à produção, não se tratando de valor fixo ou imutável;',
  'Declara ciência de que eventual aprovação de crédito imobiliário, condições de financiamento, taxas, prazos e valores dependem exclusivamente das instituições financeiras, não sendo garantidos pela incorporadora ou construtora;',
  'Reconhece que o presente instrumento tem por finalidade formalizar a intenção de compra, a reserva da unidade (após o pagamento do ato acordado) e a ciência das condições gerais do empreendimento, representando um compromisso de boa-fé entre as partes, sem, contudo, gerar obrigação definitiva de compra ou venda;',
  'Declara que recebeu as informações necessárias de forma clara e suficiente, tendo oportunidade de esclarecer dúvidas antes da assinatura do presente documento.',
] as const;

function renderLegalObservations(doc: jsPDF, startY: number, pageWidth: number, contentWidth: number): number {
  let y = startY;
  const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  y = ensureSpace(doc, y, 30, pageWidth);

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('OBSERVAÇÕES:', 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...GRAPHITE);
  const introText = ' O PROPONENTE COMPRADOR declara, para todos os fins de direito, que:';
  doc.text(introText, 14 + doc.getTextWidth('OBSERVAÇÕES: '), y);
  y += 6;

  doc.setFontSize(8);

  for (let i = 0; i < LEGAL_OBSERVATIONS_ITEMS.length; i++) {
    const item = LEGAL_OBSERVATIONS_ITEMS[i];
    const prefix = `${letters[i]}) `;
    const fullText = prefix + item;

    const lines = doc.splitTextToSize(fullText, contentWidth - 4);
    const blockHeight = lines.length * 3.5 + 4;

    y = ensureSpace(doc, y, blockHeight, pageWidth);

    // Render prefix in bold
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...GRAPHITE);
    doc.text(prefix, 14, y);

    // Render body text in normal
    const prefixWidth = doc.getTextWidth(prefix);
    doc.setFont('helvetica', 'normal');
    const bodyLines = doc.splitTextToSize(item, contentWidth - 4 - prefixWidth);

    // First line next to prefix
    if (bodyLines.length > 0) {
      doc.text(bodyLines[0], 14 + prefixWidth, y);
    }
    // Remaining lines at full indent
    for (let j = 1; j < bodyLines.length; j++) {
      y += 3.5;
      doc.text(bodyLines[j], 14 + prefixWidth, y);
    }

    y += 4; // spacing between items
  }

  doc.setTextColor(0, 0, 0);
  return y;
}
