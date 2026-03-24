import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ProSolutoFlowRow, ProSolutoSummary } from './proSolutoCalculations';
import type { Client, Property, Intermediary } from '@/types/proposal';
import { formatCurrency, formatDate, formatDateFull } from './calculations';
import dommaLogo from '@/assets/simbolo-domma.png';

// === BRAND COLORS (RGB) ===
const NAVY: [number, number, number] = [26, 47, 94];       // #1A2F5E
const BLUE_MED: [number, number, number] = [45, 90, 158];  // #2D5A9E
const WHITE: [number, number, number] = [255, 255, 255];
const GRAY_BG: [number, number, number] = [245, 247, 250]; // #F5F7FA
const GRAY_BORDER: [number, number, number] = [226, 232, 240]; // #E2E8F0
const ORANGE: [number, number, number] = [249, 115, 22];   // #F97316
const TEXT_DARK: [number, number, number] = [31, 41, 55];   // #1F2937
const TEXT_SEC: [number, number, number] = [107, 114, 128]; // #6B7280
const ALERT_BG: [number, number, number] = [255, 247, 237]; // #FFF7ED

export interface PdfData {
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

const PW = 210; // page width mm
const PH = 297; // page height mm

// ─── Mountain icon (two triangles) ───
function drawMountainIcon(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFillColor(...WHITE);
  // Back mountain (taller, slightly right)
  doc.triangle(x + w * 0.35, y, x + w, y + h, x + w * 0.05, y + h, 'F');
  // Front mountain (shorter, slightly left)
  doc.setFillColor(...WHITE);
  doc.triangle(x + w * 0.65, y + h * 0.25, x + w * 0.95, y + h, x + w * 0.35, y + h, 'F');
}

// ─── Standard header (pages 2+) ───
function addStdHeader(doc: jsPDF) {
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, PW, 18, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...WHITE);
  doc.text('DOMMA', 14, 12);
  drawMountainIcon(doc, 190, 4, 12, 10);
}

// ─── Footer (all pages) ───
function addFooter(doc: jsPDF, pageNum: number, totalPages: number) {
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(14, 285, PW - 14, 285);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Este documento não possui validade contratual. Os valores são estimativos e podem variar.', 14, 290);
  doc.text(`Página ${pageNum} de ${totalPages}`, 196, 290, { align: 'right' });
}

// ─── Card helper ───
function drawCard(doc: jsPDF, x: number, y: number, w: number, h: number, r = 3) {
  doc.setFillColor(...GRAY_BG);
  doc.roundedRect(x, y, w, h, r, r, 'F');
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, r, r, 'S');
}

// ─── Navy banner card ───
function drawNavyBanner(doc: jsPDF, x: number, y: number, w: number, h: number, text: string) {
  doc.setFillColor(...NAVY);
  doc.roundedRect(x, y, w, h, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text(text, x + w / 2, y + h / 2 + 3, { align: 'center' });
}

// ─── Section title with underline ───
function sectionTitle(doc: jsPDF, text: string, y: number, fontSize = 12): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  doc.setTextColor(...NAVY);
  doc.text(text, 14, y);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.5);
  doc.line(14, y + 1.5, 14 + doc.getTextWidth(text), y + 1.5);
  return y + 8;
}

// ─── Label + value pair ───
function labelVal(doc: jsPDF, label: string, value: string, x: number, y: number) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_SEC);
  doc.text(label, x, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...TEXT_DARK);
  doc.text(value, x, y + 5);
}

function formatCPF(cpf: string): string {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length !== 11) return cpf;
  return `${digits.slice(0,3)}.${digits.slice(3,6)}.${digits.slice(6,9)}-${digits.slice(9)}`;
}

// ════════════════════════════════════════
// PAGE 1 — Cover + Data + Financial Summary
// ════════════════════════════════════════
function renderPage1(doc: jsPDF, data: PdfData) {
  const { clients, property, summary, simulation_params } = extractData(data);

  // ─── Special header ───
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, PW, 70, 'F');

  // DOMMA text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...WHITE);
  doc.text('DOMMA', 14, 14);

  // Mountain icon
  drawMountainIcon(doc, 188, 5, 14, 12);

  // Proposta de compra
  doc.setFontSize(28);
  doc.text('Proposta', 14, 32);
  doc.text('de compra', 14, 45);

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Simulação de Fluxo de Pagamento', 14, 54);

  // Date / Validity
  doc.setFontSize(9);
  doc.text(`Data: ${formatDate(data.simulationDate)}`, 148, 22);
  doc.text('Validade: 30 dias', 148, 29);

  let y = 78;

  // ─── Dados do Cliente ───
  const mainClient = clients.find(c => c.isMainProponent) || clients[0];
  const hasSecond = clients.length > 1;
  const cardH = hasSecond ? 44 : 38;

  drawCard(doc, 10, y - 2, 190, cardH);

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text('Dados do Cliente', 16, y + 5);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(16, y + 7, 70, y + 7);

  // Row 1: Nome + CPF
  labelVal(doc, 'Nome Completo:', mainClient?.full_name || '—', 16, y + 12);
  labelVal(doc, 'CPF:', formatCPF(mainClient?.cpf || ''), 130, y + 12);

  // Row 2: CEP, Telefone, Email
  labelVal(doc, 'CEP:', mainClient?.cep || '—', 16, y + 23);
  labelVal(doc, 'Telefone:', mainClient?.phone || '—', 80, y + 23);
  labelVal(doc, 'E-mail:', mainClient?.email || '—', 130, y + 23);

  // Second proponent
  if (hasSecond) {
    const second = clients.find(c => !c.isMainProponent) || clients[1];
    if (second) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...TEXT_SEC);
      doc.text(`${second.full_name} (${second.vinculo || 'Segundo Proponente'})`, 16, y + cardH - 4);
    }
  }

  y += cardH + 6;

  // ─── Dados do Imóvel ───
  drawCard(doc, 10, y - 2, 190, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text('Dados do Imóvel', 16, y + 5);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(16, y + 7, 66, y + 7);

  labelVal(doc, 'Empreendimento:', property.empreendimento_name || '—', 16, y + 12);
  labelVal(doc, 'Bloco / Unidade:', `${property.block || '—'} / ${property.unit || '—'}`, 130, y + 12);
  y += 30;

  // ─── Limites de Comprometimento ───
  drawCard(doc, 10, y - 2, 190, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text('Limites de Comprometimento', 16, y + 5);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(16, y + 7, 90, y + 7);

  labelVal(doc, 'Renda Familiar:', formatCurrency(data.totalFamilyIncome || 0), 16, y + 12);
  labelVal(doc, 'Comprometimento:', `${data.commitmentPercentage || 30}% da renda`, 80, y + 12);
  labelVal(doc, 'Teto Mensal ideal:', formatCurrency(data.monthlyIncomeCeiling || 0), 145, y + 12);
  y += 30;

  // ─── Resumo Financeiro ───
  const rows = [
    ['Banco', data.bank || 'CAIXA'],
    ['Sistema de Amortização', data.amortizationSystem || 'SAC'],
    ['Valor de Venda', formatCurrency(summary.saleValue)],
    ['(−) Financiamento', formatCurrency(summary.financedValue)],
    ['(−) Subsídio', formatCurrency(summary.subsidy)],
    ['(−) FGTS', formatCurrency(summary.fgts)],
    ['(−) Desconto', formatCurrency(summary.discount)],
    ['(−) Entrada (Ato)', formatCurrency(summary.entryAto || 0)],
    ['(+) Documentação (5%)', formatCurrency(summary.documentationCost)],
  ];

  const finCardH = rows.length * 6 + 26;
  drawCard(doc, 10, y - 2, 190, finCardH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...NAVY);
  doc.text('Resumo Financeiro', 16, y + 5);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.line(16, y + 7, 66, y + 7);

  let ry = y + 13;
  doc.setFontSize(9);
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    doc.text(label, 18, ry);
    doc.setFont('helvetica', 'bold');
    doc.text(value, 192, ry, { align: 'right' });
    ry += 6;
  }

  // Separator line
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(16, ry, 194, ry);
  ry += 2;

  // PRÓ-SOLUTO REAL highlight bar
  doc.setFillColor(...NAVY);
  doc.roundedRect(16, ry, 178, 12, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text('PRÓ-SOLUTO REAL', 22, ry + 8);
  doc.setFontSize(11);
  doc.text(formatCurrency(summary.proSolutoReal), 188, ry + 8, { align: 'right' });
  ry += 16;

  // Prazo info below card
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  doc.text(
    `Prazo Pró-Soluto: ${data.entryTermMonths} meses | Prazo da Obra: ${data.constructionMonths} meses`,
    14, ry + 2
  );
}

// ════════════════════════════════════════
// PAGES 2-N — Payment Flow Table
// ════════════════════════════════════════
function renderFlowPages(doc: jsPDF, data: PdfData) {
  doc.addPage();
  addStdHeader(doc);

  let y = 28;
  y = sectionTitle(doc, 'Fluxo de Pagamento Mês a Mês', y);

  const tableBody: (string | { content: string; styles?: any })[][] = [];
  let lastYear = '';

  for (const row of data.flow) {
    const dateObj = new Date(row.date + 'T12:00:00');
    const yearStr = dateObj.getFullYear().toString();

    if (yearStr !== lastYear) {
      lastYear = yearStr;
      tableBody.push([
        { content: `— ${yearStr} —`, styles: { fontStyle: 'bold', fillColor: [...GRAY_BORDER], textColor: [...NAVY], colSpan: 6, halign: 'center' } } as any,
        '', '', '', '', '',
      ]);
    }

    const isAlert = row.notes?.includes('ALERTA') || row.isConstructionFeeOverLimit;

    tableBody.push([
      row.month.toString(),
      formatDateFull(row.date),
      row.proSolutoPayment > 0 ? formatCurrency(Math.round(row.proSolutoPayment * 100) / 100) : '—',
      row.constructionFee > 0 ? formatCurrency(Math.round(row.constructionFee * 100) / 100) : '—',
      formatCurrency(Math.round(row.total * 100) / 100),
      row.notes || '',
    ]);
  }

  autoTable(doc, {
    startY: y,
    head: [['Mês', 'Data', 'Pró-Soluto', 'Previsão de Tx de Obra', 'Total Comprometido', 'Obs.']],
    body: tableBody,
    theme: 'plain',
    styles: {
      fontSize: 8,
      cellPadding: { top: 2, bottom: 2, left: 2, right: 2 },
      lineColor: [...GRAY_BORDER],
      lineWidth: 0.2,
      textColor: [...TEXT_DARK],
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
      2: { halign: 'right', cellWidth: 32 },
      3: { halign: 'right', cellWidth: 38 },
      4: { halign: 'right', cellWidth: 38, fontStyle: 'bold' },
      5: { halign: 'left', cellWidth: 'auto', fontSize: 7 },
    },
    alternateRowStyles: {
      fillColor: [...GRAY_BG],
    },
    margin: { left: 14, right: 14 },
    rowPageBreak: 'avoid',
    didParseCell(hookData) {
      if (hookData.row.section === 'body' && hookData.row.raw) {
        const rawFirst = hookData.row.raw[0];
        if (typeof rawFirst === 'object') return;
        const flowIndex = data.flow.findIndex(r => r.month.toString() === rawFirst);
        if (flowIndex >= 0) {
          const flowRow = data.flow[flowIndex];
          if (flowRow.isConstructionFeeOverLimit || flowRow.notes?.includes('ALERTA')) {
            hookData.cell.styles.fillColor = [...ALERT_BG];
            if (hookData.column.index === 4 || hookData.column.index === 5) {
              hookData.cell.styles.textColor = [...ORANGE];
              hookData.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    },
    didDrawPage() {
      addStdHeader(doc);
    },
  });

  // Footnote after table
  const afterY = (doc as any).lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  doc.text(
    'A Taxa de Obra é um valor estimado baseado na evolução física da obra e na liberação de recursos pelo banco, podendo sofrer variações conforme o índice de correção (TR/IPCA) e o ritmo da construção.',
    14, afterY, { maxWidth: PW - 28 }
  );

  return afterY;
}

// ════════════════════════════════════════
// PAGE N+1 — "O que acontece a partir de agora?"
// ════════════════════════════════════════
function renderStepsPage(doc: jsPDF) {
  doc.addPage();
  addStdHeader(doc);
  let y = 28;
  y = sectionTitle(doc, 'Informações importantes:', y);

  // Banner
  drawNavyBanner(doc, 14, y, PW - 28, 12, 'O que acontece a partir de agora?');
  y += 18;

  const steps = [
    { title: 'Etapa 1: Proposta Formalizada!', text: 'Sua Carta Proposta foi enviada para a aprovação! Em poucos minutos teremos um retorno se o seu fluxo foi aprovado! O primeiro passo já foi dado!' },
    { title: 'Etapa 2: Pagamento do Ato', text: 'Após a Carta Proposta aprovada e enviada, você receberá um boleto para pagamento do ato! Importante: Sua unidade só será bloqueada após a conclusão desta etapa!' },
    { title: 'Etapa 3: Assinatura do Contrato', text: 'Em um prazo médio de 48hrs úteis o nosso time enviará o seu contrato através do email cadastrado!' },
    { title: 'Etapa 4: Recebimento dos Boas Vindas', text: 'Em um prazo de até 48hrs úteis após a assinatura do contrato, você receberá uma mensagem através do Whatsapp de atendimento da Domma! É necessário que você responda essa mensagem, pois, dessa forma, você receberá o acesso ao seu portal do cliente, e, será nele que estará disponível o seu boleto para pagamento!' },
    { title: 'Etapa 5: Início do Fluxo de Pagamento', text: 'Conforme planejado e acordado, suas parcelas de entrada estarão disponíveis mensalmente no seu aplicativo do Portal do Cliente Domma!' },
    { title: 'Etapa 6: A Jornada de Obra', text: 'Você poderá acompanhar a evolução da sua obra por fotos através do nosso site, ou por vídeo através do nosso canal do YouTube. Eles são postados uma vez ao mês!' },
    { title: 'Etapa 7: Entrega das Chaves', text: 'O Grande dia!' },
  ];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];

    // Blue circle with number
    doc.setFillColor(...BLUE_MED);
    doc.circle(22, y + 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...WHITE);
    doc.text(String(i + 1), 22, y + 5.5, { align: 'center' });

    // Connecting line
    if (i < steps.length - 1) {
      doc.setDrawColor(...BLUE_MED);
      doc.setLineWidth(0.5);
      const textLines = doc.splitTextToSize(step.text, PW - 60);
      const blockH = textLines.length * 3.5 + 10;
      doc.line(22, y + 8, 22, y + blockH);
    }

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(step.title, 30, y + 3);

    // Description
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DARK);
    const lines = doc.splitTextToSize(step.text, PW - 60);
    doc.text(lines, 30, y + 9);

    y += lines.length * 3.5 + 14;
  }
}

// ════════════════════════════════════════
// PAGE N+2 — Construction timelines
// ════════════════════════════════════════
function renderConstructionPage(doc: jsPDF) {
  doc.addPage();
  addStdHeader(doc);
  let y = 28;
  y = sectionTitle(doc, 'Informações importantes:', y);

  // ─── Card 1: Construção do Seu Sonho ───
  drawNavyBanner(doc, 14, y, PW - 28, 12, 'A Construção do Seu Sonho: Prazos e Etapas');
  y += 16;

  // Timeline visual
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);

  // House icon (left) - simple square with triangle roof
  doc.setFillColor(...NAVY);
  doc.rect(30, y, 12, 10, 'F');
  doc.triangle(28, y, 36 + 6, y, 36, y - 6, 'F');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Marco Inicial', 30, y + 16);

  // Arrow / timeline bar
  doc.setFillColor(...NAVY);
  doc.roundedRect(55, y + 2, 100, 8, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...WHITE);
  doc.text('1.095 dias (equivalente a 36 meses)', 105, y + 7.5, { align: 'center' });

  // Building icon (right) - simple
  doc.setFillColor(...NAVY);
  doc.rect(165, y - 2, 14, 12, 'F');
  doc.rect(168, y, 3, 3, 'F');
  doc.setFillColor(...WHITE);
  doc.rect(168, y + 1, 2, 2, 'F');
  doc.rect(172, y + 1, 2, 2, 'F');
  doc.rect(168, y + 5, 2, 2, 'F');
  doc.rect(172, y + 5, 2, 2, 'F');
  doc.setFontSize(7);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Conclusão da Obra', 165, y + 16);

  y += 24;

  // Demanda Mínima sub-card
  drawCard(doc, 20, y, PW - 40, 34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Período de Demanda Mínima:', 26, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_DARK);
  const dm1 = doc.splitTextToSize('• Duração: Prazo médio de 6 meses e máximo de 12 meses, contando a partir do lançamento do empreendimento.', PW - 56);
  doc.text(dm1, 28, y + 13);
  const dm2 = doc.splitTextToSize('• Período de Demanda Mínima: Antes da iniciação da etapa de obras, é necessário o cumprimento da Demanda Mínima, que possui um prazo médio de 6 meses e um máximo de 12 meses, contando a partir do lançamento do empreendimento.', PW - 56);
  doc.text(dm2, 28, y + 13 + dm1.length * 3.5 + 2);
  y += 40;

  // ─── Card 2: Flexibilidade no Cronograma ───
  drawNavyBanner(doc, 14, y, PW - 28, 12, 'Flexibilidade no Cronograma: O Prazo de Tolerância');
  y += 16;

  // Center highlight
  drawCard(doc, 30, y, PW - 60, 28);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  doc.text('O contrato prevê a possibilidade de prorrogação da', PW / 2, y + 6, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...NAVY);
  doc.text('180 dias corridos', PW / 2, y + 16, { align: 'center' });
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...BLUE_MED);
  doc.text('após prazo final de 36 meses', PW / 2, y + 22, { align: 'center' });
  y += 32;

  // Bullets
  const bullets2 = [
    ['Fundamento Legal:', 'Esta cláusula está alinhada com o Artigo 43-A da Lei de Incorporação Imobiliária.'],
    ['O Que Significa:', 'A incorporadora tem essa margem adicional para lidar com imprevistos na construção sem que isso configure um atraso passível de penalidade.'],
    ['Observação:', 'O prazo de tolerância pode ser estendido em situações de força maior (ex: pandemias, falta de materiais, etc.), conforme Cláusula 11.3.'],
  ];

  for (const [label, text] of bullets2) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(`• ${label}`, 20, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    const bLines = doc.splitTextToSize(text, PW - 70);
    doc.text(bLines, 20 + doc.getTextWidth(`• ${label} `), y);
    y += bLines.length * 3.5 + 4;
  }
  y += 4;

  // ─── Card 3: Direitos em Caso de Atraso ───
  drawNavyBanner(doc, 14, y, PW - 28, 12, 'Seus Direitos em Caso de Atraso na entrega');
  y += 16;

  // Highlight box
  drawCard(doc, 20, y, PW - 40, 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...BLUE_MED);
  doc.text('A indenização é devida se a entrega ultrapassar os', PW / 2, y + 6, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  const atrasoLines = doc.splitTextToSize('48 meses máximos (Considerando período de Obras + Período de Demanda Mínima) + 180 dias de tolerância (Caso necessário)', PW - 60);
  doc.text(atrasoLines, PW / 2, y + 12, { align: 'center', maxWidth: PW - 60 });
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_SEC);
  doc.text('e desde que o atraso não tenha sido causado por você.', PW / 2, y + 26, { align: 'center' });
  y += 36;

  // Penalidade title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Penalidade para a Incorporadora (Cláusula 8.2.2):', 20, y);
  y += 5;

  const penBullets = [
    ['Valor:', 'Indenização de 1% do valor efetivamente pago por você à incorporadora.'],
    ['Frequência:', "Para cada mês de atraso, calculado 'pro rata die' (proporcional aos dias)."],
    ['Correção:', 'O valor é corrigido monetariamente.'],
    ['Período:', "A multa é devida até a data de expedição do 'Habite-se'."],
  ];

  for (const [label, text] of penBullets) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(`• ${label}`, 22, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    doc.text(text, 22 + doc.getTextWidth(`• ${label} `), y);
    y += 5;
  }
}

// ════════════════════════════════════════
// PAGE N+3 — Desistência + Arrependimento
// ════════════════════════════════════════
function renderDesistenciaPage(doc: jsPDF) {
  doc.addPage();
  addStdHeader(doc);
  let y = 28;
  y = sectionTitle(doc, 'Informações importantes:', y);

  // ─── Card 1: Cenários de Desistência ───
  drawNavyBanner(doc, 14, y, PW - 28, 12, 'Cenários de Desistência: Entenda as Consequências');
  y += 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Situação:', 20, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Desfazimento do contrato (distrato) ou rescisão por inadimplência da compradora.', 20, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Principal Consequência (Cláusula 9.1 / 7.1):', 20, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Do valor pago por você, serão deduzidos a comissão de corretagem e a pena convencional.', 20, y);
  y += 10;

  // Pena Convencional highlight
  drawCard(doc, 30, y, PW - 60, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...NAVY);
  doc.text('Pena Convencional de 50% da quantia paga.', PW / 2, y + 9, { align: 'center' });
  y += 20;

  // Por que 50%?
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Por que 50%?', 20, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  const pqLines = doc.splitTextToSize(
    'O empreendimento está submetido ao regime de Patrimônio de Afetação. Isso significa que os recursos da obra são separados do patrimônio da incorporadora, protegendo a construção. A lei permite uma multa maior nesses casos (Lei 13.786/18).',
    PW - 40
  );
  doc.text(pqLines, 20, y);
  y += pqLines.length * 3.5 + 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Prazo para Restituição: ', 20, y);
  doc.setFont('helvetica', 'normal');
  doc.text("O valor a ser restituído (após as deduções) será pago em até 30 dias após a expedição do Habite-se", 20 + doc.getTextWidth('Prazo para Restituição: '), y);
  y += 12;

  // ─── Card 2: Direito de Arrependimento ───
  drawNavyBanner(doc, 14, y, PW - 28, 12, 'Sua Janela de Reflexão: O Direito de Arrependimento');
  y += 16;

  // O que é?
  drawCard(doc, 20, y, PW - 40, 22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('O que é?', 26, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_DARK);
  const oqLines = doc.splitTextToSize(
    'Você tem o direito de se arrepender da compra no prazo de 7 dias corridos após a assinatura do contrato, caso ele tenha sido firmado em estandes de vendas ou fora da sede da incorporadora (conforme Art. 49 do Código de Defesa do Consumidor).',
    PW - 52
  );
  doc.text(oqLines, 26, y + 11);
  y += 26;

  // Como Funciona?
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('Como Funciona?', 20, y);
  y += 5;

  const comoBullets = [
    ['Reembolso:', 'Caso exerça esse direito, todos os valores pagos, inclusive comissão de corretagem, são devolvidos integralmente.'],
    ['Como Exercer:', 'Você deve comunicar a decisão pelos canais oficiais da incorporadora.'],
    ['Contato para Notificação:', '(21) 2466-1959'],
  ];

  for (const [label, text] of comoBullets) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(`• ${label}`, 22, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...TEXT_DARK);
    const bLines = doc.splitTextToSize(text, PW - 70);
    doc.text(bLines, 22 + doc.getTextWidth(`• ${label} `), y);
    y += bLines.length * 3.5 + 3;
  }
  y += 4;

  // Separator
  doc.setDrawColor(...GRAY_BORDER);
  doc.setLineWidth(0.3);
  doc.line(20, y, PW - 20, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Importante: ', 20, y);
  doc.setFont('helvetica', 'normal');
  doc.text('Após os 7 dias, o contrato se torna irretratável, e as regras de desistência do slide anterior passam a valer.', 20 + doc.getTextWidth('Importante: '), y, { maxWidth: PW - 50 });
}

// ════════════════════════════════════════
// LAST PAGE — Observações + Assinatura
// ════════════════════════════════════════
function renderSignaturePage(doc: jsPDF, data: PdfData) {
  doc.addPage();
  addStdHeader(doc);
  let y = 28;
  y = sectionTitle(doc, 'Observações:', y);

  // Navy faixa intro
  drawNavyBanner(doc, 14, y, PW - 28, 10, 'O PROPONENTE COMPRADOR declara, para todos os fins de direito, que:');
  y += 14;

  const items = [
    'Tem plena ciência de que o presente documento possui natureza meramente preliminar e declaratória, não constituindo promessa de compra e venda, contrato definitivo ou qualquer obrigação de transferência de propriedade, a qual somente ocorrerá mediante a assinatura da Promessa de Compra e Venda ou instrumento definitivo equivalente;',
    'Reconhece que todas as condições comerciais, jurídicas e financeiras definitivas, incluindo valores, prazos, índices de correção, penalidades, hipóteses de rescisão, direitos e deveres das partes, estarão exclusivamente previstas na Promessa de Compra e Venda, a qual prevalecerá sobre qualquer informação anterior;',
    'Declara estar ciente de que os prazos informados neste momento possuem caráter estimativo e meramente previsional, podendo sofrer alterações em razão de fatores técnicos, administrativos, comerciais, legais ou de mercado, sendo que os prazos válidos e exigíveis serão aqueles expressamente previstos na Promessa de Compra e Venda;',
    'Declara ter sido informado e estar plenamente ciente da existência da taxa de obra, a qual poderá ser cobrada durante o período de construção do empreendimento, conforme previsto na legislação aplicável e no contrato definitivo;',
    'Reconhece que os valores da taxa de obra podem sofrer variações, em razão de fatores como evolução do saldo devedor, índices de atualização, cronograma físico-financeiro da obra e condições do financiamento à produção, não se tratando de valor fixo ou imutável;',
    'Declara ciência de que eventual aprovação de crédito imobiliário, condições de financiamento, taxas, prazos e valores dependem exclusivamente das instituições financeiras, não sendo garantidos pela incorporadora ou construtora;',
    'Reconhece que o presente instrumento tem por finalidade formalizar a intenção de compra, a reserva da unidade (após o pagamento do ato acordado) e a ciência das condições gerais do empreendimento, representando um compromisso de boa-fé entre as partes, sem, contudo, gerar obrigação definitiva de compra ou venda;',
    'Declara que recebeu as informações necessárias de forma clara e suficiente, tendo oportunidade de esclarecer dúvidas antes da assinatura do presente documento.',
  ];
  const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  doc.setFontSize(8);

  for (let i = 0; i < items.length; i++) {
    const prefix = `${letters[i]}.  `;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...TEXT_DARK);
    doc.text(prefix, 20, y);

    doc.setFont('helvetica', 'normal');
    const prefW = doc.getTextWidth(prefix);
    const bodyLines = doc.splitTextToSize(items[i], PW - 44 - prefW);

    // First line next to prefix
    if (bodyLines.length > 0) {
      doc.text(bodyLines[0], 20 + prefW, y);
    }
    for (let j = 1; j < bodyLines.length; j++) {
      y += 3.5;
      doc.text(bodyLines[j], 20 + prefW, y);
    }
    y += 5;
  }

  // ─── Signature area ───
  y = Math.max(y + 6, 230);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...TEXT_SEC);
  doc.text('Declaro que tomei ciência das condições apresentadas neste documento.', PW / 2, y, { align: 'center' });
  doc.text('Este documento não possui validade contratual.', PW / 2, y + 5, { align: 'center' });
  y += 16;

  // Left signature line
  doc.setDrawColor(...TEXT_DARK);
  doc.setLineWidth(0.4);
  doc.line(25, y, 95, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text('Cliente (Proponente 1)', 60, y + 5, { align: 'center' });

  const mainClient = data.clients.find(c => c.isMainProponent) || data.clients[0];
  doc.setFont('helvetica', 'bold');
  doc.text(mainClient?.full_name || '', 60, y + 10, { align: 'center' });

  // Right signature line
  doc.line(115, y, 185, y);
  doc.setFont('helvetica', 'normal');
  doc.text('Representante Legal – Domma', 150, y + 5, { align: 'center' });
}

// ─── Helper to extract unified data ───
function extractData(data: PdfData) {
  return {
    clients: data.clients,
    property: data.property,
    summary: data.summary,
    simulation_params: {
      entryTermMonths: data.entryTermMonths,
      constructionMonths: data.constructionMonths,
    },
  };
}

// ════════════════════════════════════════
// MAIN EXPORT
// ════════════════════════════════════════
export function generatePaymentFlowPdf(data: PdfData): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Page 1 — Cover
  renderPage1(doc, data);

  // Pages 2..N — Payment Flow
  renderFlowPages(doc, data);

  // Page N+1 — Steps
  renderStepsPage(doc);

  // Page N+2 — Construction timelines
  renderConstructionPage(doc);

  // Page N+3 — Desistência
  renderDesistenciaPage(doc);

  // Last page — Observações + Assinatura
  renderSignaturePage(doc, data);

  // Add footers to all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    addFooter(doc, p, totalPages);
  }

  // Save
  const clientName = (data.clients.find(c => c.isMainProponent) || data.clients[0])?.full_name?.replace(/\s+/g, '_') || 'cliente';
  const hoje = new Date();
  const fileDate = hoje.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/').reverse().join('-');
  doc.save(`proposta_compra_${clientName}_${fileDate}.pdf`);
}
