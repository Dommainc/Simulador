import jsPDF from 'jspdf';
import type { ProSolutoFlowRow, ProSolutoSummary } from './proSolutoCalculations';
import type { Client, Property, Intermediary } from '@/types/proposal';
import { formatCurrency, formatDate, formatDateFull } from './calculations';
import { ultimoMesComEntrada } from './parcelasEntrada';
import type { DadosPix } from './pix';
import { buscarPixDoEmpreendimento } from './pixEmpreendimento';
import { simulacaoFoiCancelada } from './statusPdf';
import { tipoDaSimulacao, type PendenciaVenda, type TipoVenda } from './tiposDeVenda';
import { montarTermoVendaFutura, type DetalhePendencias } from './termoVendaFutura';
import { clientesParaAssinar, marcadorAssinatura, marcadorTermo } from './marcadoresAssinatura';
import seloAprovadoUrl from '@/assets/selo-aprovado.png';
import logoWideUrl from '@/assets/pdf/logo-domma-horizontal.png';
import logoSymbolUrl from '@/assets/pdf/logo-domma-simbolo.png';
import poppinsRegularUrl from '@/assets/fonts/Poppins-Regular.ttf';
import poppinsSemiUrl from '@/assets/fonts/Poppins-SemiBold.ttf';
import poppinsBoldUrl from '@/assets/fonts/Poppins-Bold.ttf';

// ─── Paleta (modelo "Intenção de compra") ───
export type RGB = [number, number, number];
export const NAVY: RGB = [16, 41, 73]; // #102949
const BLUE: RGB = [13, 86, 173]; // #0D56AD — sublinhados
const BLUE_D: RGB = [14, 73, 164]; // #0E49A4 — selos / círculos
export const GRAY: RGB = [148, 159, 157]; // rótulos e rodapé
export const TEXT: RGB = [46, 63, 80]; // texto de tabela
export const WHITE: RGB = [255, 255, 255];
const PAGE_BG: RGB = [245, 245, 245];
export const ZEBRA: RGB = [244, 249, 249];
export const BORDER: RGB = [231, 237, 239];
const PANEL: RGB = [240, 246, 250];
const PANEL_B: RGB = [197, 220, 237];
const STEP_ALT: RGB = [237, 245, 251];
const FIN_BG: RGB = [219, 234, 254];
export const SUB_COVER: RGB = [215, 220, 219];
// Gradiente do cabeçalho / rodapé: 0 → #102848, 50% → #084C9F, 100% → #0D57AE (termina em x=479 e segue chapado)
const G0: RGB = [16, 40, 72];
const G1: RGB = [8, 76, 159];
const G2: RGB = [13, 87, 174];

export interface PdfData {
  clients: Client[];
  property: Property;
  intermediary: Intermediary;
  summary: ProSolutoSummary;
  flow: ProSolutoFlowRow[];
  simulationDate: string;
  constructionMonths: number;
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
  /** PIX da SPE do empreendimento. Ausente: buscado ao gerar; null: sem PIX. */
  pix?: DadosPix | null;
  /** Tipo de venda. Ausente: lido de simulation_params (prévia de Aprovações) ou Venda Normal. */
  tipoVenda?: TipoVenda;
  /** Pendências do cliente, só na Venda Futura (aparecem no termo de ciência). */
  pendencias?: PendenciaVenda[];
  /** Providência e prazo de cada pendência (termo de ciência). */
  pendenciasDetalhe?: DetalhePendencias;
}

type ParamsDoPdf = { tipo_venda?: TipoVenda; pendencias_venda?: PendenciaVenda[]; pendencias_detalhe?: DetalhePendencias } | undefined;

/** A prévia de Aprovações entrega dados_completos crus: o tipo só existe em simulation_params. */
export function tipoDoPdf(data: PdfData): TipoVenda {
  const params = (data as { simulation_params?: ParamsDoPdf }).simulation_params;
  return data.tipoVenda ?? tipoDaSimulacao(params);
}

export function pendenciasDoPdf(data: PdfData): PendenciaVenda[] {
  const params = (data as { simulation_params?: ParamsDoPdf }).simulation_params;
  return data.pendencias ?? params?.pendencias_venda ?? [];
}

export function detalheDoPdf(data: PdfData): DetalhePendencias {
  const params = (data as { simulation_params?: ParamsDoPdf }).simulation_params;
  return data.pendenciasDetalhe ?? params?.pendencias_detalhe ?? {};
}

/**
 * Só para exibição no PDF (o dado salvo não muda). Quando o campo Gerente traz
 * mais de um nome, tira o prefixo "Gerente " e a gerente "Ana Karla" da lista.
 * Um nome só (ex.: "Ana Karla") segue como está.
 */
export function gerenteParaPdf(nome: string | null | undefined): string {
  const original = (nome ?? '').trim();
  const semPrefixo = original.replace(/^gerente\s+/i, '');
  const nomes = semPrefixo.split(',').map((n) => n.trim()).filter(Boolean);
  if (nomes.length < 2) return original;
  const restantes = nomes.filter((n) => n.toLowerCase() !== 'ana karla');
  return restantes.length ? restantes.join(', ') : original;
}

// Unidade: pt (A4 = 595,28 x 841,89)
export const PW = 595.28;
export const PH = 841.89;
const GRAD_W = 479;
export const CARD_X = 60;
export const CARD_W = 475;
export const CONTENT_BOTTOM = 738;

type FontKey = 'r' | 's' | 'b';
const FAMILY: Record<FontKey, string> = { r: 'PoppinsR', s: 'PoppinsS', b: 'PoppinsB' };

// ─── Assets ───
async function fetchBase64(url: string): Promise<string> {
  const buf = await (await fetch(url)).arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function loadImageAsBase64(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = url;
  });
}

export async function registerFonts(doc: jsPDF) {
  const list: [string, FontKey, string][] = [
    [poppinsRegularUrl, 'r', 'Poppins-Regular.ttf'],
    [poppinsSemiUrl, 's', 'Poppins-SemiBold.ttf'],
    [poppinsBoldUrl, 'b', 'Poppins-Bold.ttf'],
  ];
  for (const [url, key, file] of list) {
    doc.addFileToVFS(file, await fetchBase64(url));
    doc.addFont(file, FAMILY[key], 'normal');
  }
}

// ─── Primitivas ───
export function txt(
  doc: jsPDF, font: FontKey, size: number, color: RGB, s: string, x: number, y: number,
  align: 'left' | 'center' | 'right' = 'left',
) {
  doc.setFont(FAMILY[font], 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(s, x, y, { align });
}

function setF(doc: jsPDF, font: FontKey, size: number) {
  doc.setFont(FAMILY[font], 'normal');
  doc.setFontSize(size);
}

function wrap(doc: jsPDF, font: FontKey, size: number, s: string, w: number): string[] {
  setF(doc, font, size);
  return doc.splitTextToSize(s, w) as string[];
}

export function fit(doc: jsPDF, font: FontKey, size: number, s: string, maxW: number): { s: string; size: number } {
  let sz = size;
  setF(doc, font, sz);
  while (doc.getTextWidth(s) > maxW && sz > 6.5) { sz -= 0.5; setF(doc, font, sz); }
  if (doc.getTextWidth(s) > maxW) {
    let t = s;
    while (t.length > 1 && doc.getTextWidth(t + '…') > maxW) t = t.slice(0, -1);
    s = t + '…';
  }
  return { s, size: sz };
}

export function fillRR(doc: jsPDF, x: number, y: number, w: number, h: number, r: number, fill: RGB, stroke?: RGB, lw = 0.57) {
  doc.setFillColor(...fill);
  if (stroke) {
    doc.setDrawColor(...stroke);
    doc.setLineWidth(lw);
    doc.roundedRect(x, y, w, h, r, r, 'FD');
  } else {
    doc.roundedRect(x, y, w, h, r, r, 'F');
  }
}

function hGradient(doc: jsPDF, x: number, y: number, w: number, h: number) {
  const steps = 160;
  const sw = w / steps;
  for (let i = 0; i < steps; i++) {
    const t = (x + (i + 0.5) * sw) / GRAD_W;
    const tt = Math.min(1, Math.max(0, t));
    const [a, b, u] = tt < 0.5 ? [G0, G1, tt / 0.5] : [G1, G2, (tt - 0.5) / 0.5];
    doc.setFillColor(
      Math.round(a[0] + (b[0] - a[0]) * u),
      Math.round(a[1] + (b[1] - a[1]) * u),
      Math.round(a[2] + (b[2] - a[2]) * u),
    );
    doc.rect(x + i * sw, y, sw + 0.6, h, 'F');
  }
}

function formatCPF(cpf: string): string {
  const d = cpf.replace(/\D/g, '');
  return d.length !== 11 ? cpf : `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export interface Assets { logoWide: string; logoSymbol: string; }

export function pageChrome(doc: jsPDF, a: Assets, headerH: number) {
  doc.setFillColor(...PAGE_BG);
  doc.rect(0, 0, PW, PH, 'F');
  doc.setFillColor(...G2);
  doc.rect(0, 0, PW, headerH, 'F');
  hGradient(doc, 0, 0, GRAD_W, headerH);
  hGradient(doc, 0, PH - 22, GRAD_W, 22);
  doc.setFillColor(...G2);
  doc.rect(GRAD_W - 0.6, PH - 22, PW - GRAD_W + 0.6, 22, 'F');
  doc.addImage(a.logoWide, 'PNG', 40.6, 46, 78.4, 12);
  doc.addImage(a.logoSymbol, 'PNG', 517.2, 46, 36, 11.8);
}

// Página interna: cabeçalho 72pt + cartão branco
function newStdPage(doc: jsPDF, a: Assets) {
  doc.addPage();
  pageChrome(doc, a, 72);
  fillRR(doc, CARD_X, 99, CARD_W, 653, 6, WHITE);
}

export function sectionTitle(doc: jsPDF, s: string, x: number, y: number) {
  txt(doc, 'b', 12, NAVY, s, x, y);
  const w = doc.getTextWidth(s);
  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.9);
  doc.line(x + 1, y + 3.4, x + w, y + 3.4);
}

export function addFooter(doc: jsPDF, n: number, total: number) {
  txt(doc, 'r', 6, GRAY, 'Este documento não possui validade contratual. Os valores são estimativos e podem variar.', 60, 798);
  txt(doc, 'r', 6, GRAY, `Página ${n} de ${total}`, 535, 798, 'right');
}

export function cardTitle(doc: jsPDF, s: string, x: number, y: number) {
  txt(doc, 'b', 12, NAVY, s, x, y);
  const w = doc.getTextWidth(s);
  doc.setDrawColor(...BLUE);
  doc.setLineWidth(0.9);
  doc.line(x + 1, y + 4, x + w, y + 4);
}

function pill(doc: jsPDF, x: number, y: number, w: number, h: number, s: string, align: 'center' | 'left' = 'center') {
  fillRR(doc, x, y, w, h, 6, NAVY);
  if (align === 'center') txt(doc, 'b', 10, WHITE, s, x + w / 2, y + h / 2 + 3.6, 'center');
  else txt(doc, 'b', 10, WHITE, s, x + 22, y + h / 2 + 3.6);
}

function justify(doc: jsPDF, lines: string[], x: number, y: number, w: number, pitch: number, font: FontKey, size: number, color: RGB): number {
  setF(doc, font, size);
  doc.setTextColor(...color);
  lines.forEach((line, i) => {
    const words = line.trim().split(/\s+/);
    if (i === lines.length - 1 || words.length < 2) { doc.text(line, x, y + i * pitch); return; }
    const sum = words.reduce((s, wd) => s + doc.getTextWidth(wd), 0);
    const gap = (w - sum) / (words.length - 1);
    let cx = x;
    for (const wd of words) { doc.text(wd, cx, y + i * pitch); cx += doc.getTextWidth(wd) + gap; }
  });
  return y + lines.length * pitch;
}

// • Rótulo em negrito + texto (recuo pendente)
function bullet(doc: jsPDF, label: string, text: string, x: number, y: number, right: number, pitch = 8): number {
  txt(doc, 'r', 8, NAVY, '•', x, y + 1);
  setF(doc, 'b', 6);
  const lw = doc.getTextWidth(label);
  const tx = x + 7 + lw + 4;
  txt(doc, 'b', 6, NAVY, label, x + 7, y);
  const lines = wrap(doc, 'r', 6, text, right - tx);
  txt(doc, 'r', 6, TEXT, '', tx, y);
  lines.forEach((l, i) => txt(doc, 'r', 6, TEXT, l, tx, y + i * pitch));
  return y + lines.length * pitch;
}

// ════════════════════════════════════════
// PÁGINA 1 — Capa
// ════════════════════════════════════════
function renderCover(doc: jsPDF, data: PdfData, a: Assets): { y: number; onCover: boolean } {
  const { clients, property, summary } = data;
  const tipo = tipoDoPdf(data);
  const direta = tipo === 'direta';
  pageChrome(doc, a, 216);

  txt(doc, 'b', 38.7, WHITE, 'Proposta', 39, 102);
  txt(doc, 'b', 38.7, WHITE, 'de compra', 39, 142);
  txt(doc, 'r', 12, SUB_COVER, direta ? 'Venda Direta — Simulação de Fluxo de Pagamento' : 'Simulação de Fluxo de Pagamento', 39, 165);
  // Data de emissão do documento (hoje, no fuso de Brasília). `simulationDate`
  // é a data de INÍCIO do fluxo, que o sistema define como o 1º dia do mês
  // seguinte — não é a data da proposta.
  const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  txt(doc, 'r', 10, WHITE, `Data: ${hoje}`, 553, 82, 'right');

  let y = 189;
  let onCover = true;
  const limit = () => (onCover ? 792 : CONTENT_BOTTOM);
  const ensure = (h: number) => {
    if (y + h > limit()) {
      newStdPage(doc, a);
      onCover = false;
      y = 115;
    }
  };

  const CX = [83, 219, 366];
  const CARD_L = 62, CARD_WD = 470;

  const card = (title: string, h: number) => {
    ensure(h);
    fillRR(doc, CARD_L, y, CARD_WD, h, 5.4, WHITE);
    cardTitle(doc, title, 75, y + 24);
  };
  const field = (label: string, value: string, x: number, ly: number, maxW: number) => {
    txt(doc, 'r', 8, GRAY, label, x, ly);
    const f = fit(doc, 'r', 9, value || '—', maxW);
    // Desenha no tamanho que o fit escolheu: antes ficava fixo em 9pt e o e-mail longo invadia a coluna ao lado.
    txt(doc, 'r', f.size, NAVY, f.s, x, ly + 15);
  };

  const clientCard = (c: Client, title: string) => {
    // E-mail tem largura própria: é longo e não pode invadir a coluna da renda.
    const rows = 5;
    const h = 77 + (rows - 1) * 30;
    card(title, h);
    const r0 = y + 45;
    const w1 = 128, w2 = 275, wTudo = 430;
    field('Nome Completo:', c.full_name || '—', CX[0], r0, w2);
    field('CPF:', formatCPF(c.cpf || ''), CX[2], r0, 150);
    field('RG:', c.rg || '—', CX[0], r0 + 30, w1);
    field('Data de Nascimento:', c.birth_date ? formatDate(c.birth_date) : '—', CX[1], r0 + 30, 140);
    field('Estado Civil:', c.estado_civil || '—', CX[2], r0 + 30, 150);
    field('Telefone:', c.phone || '—', CX[0], r0 + 60, w1);
    field('Renda Mensal:', formatCurrency(c.monthly_income), CX[2], r0 + 60, 150);
    field('E-mail:', c.email || '—', CX[0], r0 + 90, wTudo);
    field('CEP:', c.cep || '—', CX[0], r0 + 120, w1);
    field('Endereço:', c.address || '—', CX[1], r0 + 120, 290);
    y += h + 15;
  };

  const main = clients.find(c => c.isMainProponent) || clients[0];
  const associates = clients.filter(c => c !== main);
  clientCard(main, 'Dados do Cliente Principal');
  associates.forEach((as, i) => clientCard(as, `Dados do ${as.vinculo ? as.vinculo : `Associado ${i + 1}`}`));

  if (data.hasGuarantor && data.guarantorName) {
    const h = 107;
    card('Fiador', h);
    field('Nome:', data.guarantorName, CX[0], y + 45, 270);
    field('E-mail:', data.guarantorEmail || '—', CX[0], y + 75, 430);
    y += h + 15;
  }

  // Dados do imóvel. Com PIX cadastrado no empreendimento, o card ganha duas
  // linhas: o favorecido (razão social, longa) ocupa a largura toda.
  const pix = data.pix;
  const imovelH = pix ? 136 : 76;
  card('Dados do Imóvel', imovelH);
  field('Empreendimento:', property.empreendimento_name || '—', CX[0], y + 44, 130);
  field('Bloco / Unidade:', `${property.block || '—'} / ${property.unit || '—'}`, CX[1], y + 44, 140);
  // A prévia da tela de Aprovações entrega dados_completos como estão, sem
  // `modalidade` na raiz — nesse caso ela só existe dentro de simulation_params.
  const modalidadeBase = data.modalidade || (data as any).simulation_params?.modalidade || (direta ? 'Venda Direta' : '');
  // Na Venda Futura o tipo aparece junto da modalidade; na Direta a modalidade já é "Venda Direta".
  const modalidade = tipo === 'futura' ? `${modalidadeBase || '—'} · Venda Futura` : modalidadeBase;
  field('Modalidade:', modalidade || '—', CX[2], y + 44, 150);
  if (pix) {
    txt(doc, 'r', 8, GRAY, 'Favorecido (PIX):', CX[0], y + 74);
    const fav = fit(doc, 'r', 9, pix.favorecido || '—', 420);
    txt(doc, 'r', fav.size, NAVY, fav.s, CX[0], y + 89);
    field('Chave PIX (CNPJ):', pix.cnpj, CX[0], y + 104, 130);
    field('Banco:', pix.banco || '—', CX[1], y + 104, 140);
  }
  y += imovelH + 15;

  // Dados do intermediador
  const inter = data.intermediary ?? {};
  card('Dados do Intermediador', 106);
  // Nomes de pessoas costumam ser longos: colunas mais largas que as dos outros
  // cartões, e a fonte encolhe (fit) até o nome caber no espaço da coluna.
  const CI = [83, 235, 390];
  const campoAjustado = (label: string, value: string, x: number, ly: number, maxW: number) => {
    txt(doc, 'r', 8, GRAY, label, x, ly);
    const f = fit(doc, 'r', 9, value || '—', maxW);
    txt(doc, 'r', f.size, NAVY, f.s, x, ly + 15);
  };
  campoAjustado('Corretor:', inter.corretor_name || '—', CI[0], y + 44, 144);
  campoAjustado('Gerente:', gerenteParaPdf(inter.manager_name) || '—', CI[1], y + 44, 147);
  campoAjustado('Coordenador:', inter.coordinator_name || '—', CI[2], y + 44, 130);
  campoAjustado('Imobiliária:', inter.imobiliaria_name || '—', CI[0], y + 74, 144);
  campoAjustado('CCA:', inter.cca_company_name || '—', CI[1], y + 74, 285);
  y += 106 + 15;

  // Limites (a Venda Direta não tem análise de crédito, então não há teto de renda)
  if (!direta) {
    card('Limites de Comprometimento', 76);
    field('Renda Familiar:', formatCurrency(data.totalFamilyIncome || 0), CX[0], y + 44, 130);
    field('Comprometimento:', `${data.commitmentPercentage || 30}% da renda`, CX[1], y + 44, 140);
    field('Teto Mensal ideal:', formatCurrency(data.monthlyIncomeCeiling || 0), CX[2], y + 44, 150);
    y += 76 + 15;
  }

  // Resumo financeiro
  const valorFinal = formatCurrency(summary.valorFinalVenda ?? Math.max(0, summary.saleValue - (summary.discount || 0)));
  const rows: [string, string, number][] = direta
    ? [
        // Venda Direta: sem banco, amortização, financiamento, subsídio nem FGTS.
        ['Valor de Avaliação', formatCurrency(summary.appraisalValue || 0), 0],
        ['Valor de Venda', formatCurrency(summary.saleValue), 0],
        ['Valor Final de Venda', valorFinal, 0],
        ['(-) Desconto', formatCurrency(summary.discount), 1],
        ['(-) Entrada (Ato mínimo de 40%)', formatCurrency(summary.entryAto || 0), 1],
        ['(+) Documentação (5%)', formatCurrency(summary.documentationCost), 0],
      ]
    : [
        ['Banco', data.bank || 'CAIXA', 0],
        ['Sistema de Amortização', data.amortizationSystem || (data as any).approval_letter?.amortization_system || 'SAC', 0],
        ['Valor de Avaliação', formatCurrency(summary.appraisalValue || 0), 0],
        ['Valor de Venda', formatCurrency(summary.saleValue), 0],
        ['Valor Final de Venda', valorFinal, 0],
        ['(-) Financiamento', formatCurrency(summary.financedValue), 1],
        ['(-) Subsídio', formatCurrency(summary.subsidy), 1],
        ['(-) FGTS', formatCurrency(summary.fgts), 1],
        ['(-) Desconto', formatCurrency(summary.discount), 1],
        ['(-) Entrada (Ato)', formatCurrency(summary.entryAto || 0), 1],
        ['(+) Documentação (5%)', formatCurrency(summary.documentationCost), 0],
      ];
  const baselines = direta ? [46, 57, 68, 82, 96, 110] : [46, 57, 68, 79, 90, 104, 118, 132, 146, 160, 174];
  const boxY = baselines[baselines.length - 1] + 13;
  const finH = boxY + 31 + 18;
  ensure(finH + 22);
  const top = y;
  fillRR(doc, CARD_L, top, CARD_WD, finH, 5.4, WHITE);
  cardTitle(doc, 'Resumo Financeiro', 75, top + 24);
  rows.forEach(([label, value, sub], i) => {
    const by = top + baselines[i];
    txt(doc, 'r', 8, GRAY, label, sub ? 88 : 82, by);
    txt(doc, 's', 9, NAVY, value, 520, by, 'right');
  });
  fillRR(doc, 103, top + boxY, 392, 31, 6, NAVY);
  txt(doc, 'b', 10, WHITE, direta ? 'SALDO PARCELADO COM A CONSTRUTORA' : 'TOTAL DA ENTRADA', 114, top + boxY + 20.5);
  txt(doc, 'b', 10, WHITE, formatCurrency(summary.proSolutoReal), 484, top + boxY + 20.5, 'right');

  const ultima = ultimoMesComEntrada(data.flow);
  const prazoTexto = ultima !== null ? `${ultima} meses` : 'a combinar';
  txt(doc, 'r', 8, GRAY, `${direta ? 'Prazo do parcelamento' : 'Prazo da Entrada'}: ${prazoTexto} | Prazo da Obra: ${data.constructionMonths} meses`, 61, top + finH + 17);
  return { y, onCover };
}

// ════════════════════════════════════════
// Fluxo de pagamento (tabela)
// ════════════════════════════════════════
const COLS = [75, 97, 143, 197, 285, 365, 457, 527];
const HEAD = ['Mês', 'Data', 'Entrada', 'Taxa de Obra Estimada', 'Total Comprometido', 'Obs.', 'Comprometimento'];

// Venda Direta: sem taxa de obra nem comprometimento de renda.
const COLS_DIRETA = [75, 107, 185, 295, 405, 527];
const HEAD_DIRETA = ['Mês', 'Data', 'Parcela', 'Total', 'Obs.'];

function tableHeader(doc: jsPDF, y: number, cols: number[] = COLS, head: string[] = HEAD) {
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.57);
  for (let c = 0; c < head.length; c++) {
    doc.setFillColor(...NAVY);
    doc.rect(cols[c], y, cols[c + 1] - cols[c], 19, 'FD');
    const h = fit(doc, 's', 7, head[c], cols[c + 1] - cols[c] - 4);
    txt(doc, 's', h.size, WHITE, h.s, (cols[c] + cols[c + 1]) / 2, y + 12, 'center');
  }
}

function renderFlow(doc: jsPDF, data: PdfData, a: Assets): number {
  const direta = tipoDoPdf(data) === 'direta';
  const cols = direta ? COLS_DIRETA : COLS;
  const head = direta ? HEAD_DIRETA : HEAD;
  const ncols = head.length;
  newStdPage(doc, a);
  sectionTitle(doc, 'Fluxo de Pagamento Mês a Mês', 74, 127);
  let y = 145;
  tableHeader(doc, y, cols, head);
  y += 19;

  const visible = data.flow.filter(r => r.proSolutoPayment > 0 || r.constructionFee > 0 || (r.financingInstallment ?? 0) > 0);
  const money = (v: number) => (v > 0 ? formatCurrency(Math.round(v * 100) / 100) : '—');
  let lastYear = '';
  let zebra = 0;

  const page = () => {
    newStdPage(doc, a);
    sectionTitle(doc, 'Fluxo de Pagamento Mês a Mês', 74, 127);
    y = 145;
    tableHeader(doc, y, cols, head);
    y += 19;
  };

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.57);
  for (const row of visible) {
    const yearStr = new Date(row.date + 'T12:00:00').getFullYear().toString();
    if (yearStr !== lastYear) {
      lastYear = yearStr;
      if (y + 33 + 17.6 > CONTENT_BOTTOM) page();
      for (let c = 0; c < ncols; c++) {
        doc.setFillColor(...(c === 0 ? BLUE_D : ZEBRA));
        doc.rect(cols[c], y, cols[c + 1] - cols[c], 33, 'FD');
      }
      const cx = (cols[0] + cols[1]) / 2;
      txt(doc, 's', 7, WHITE, '—', cx, y + 11, 'center');
      txt(doc, 's', 7, WHITE, yearStr, cx, y + 19, 'center');
      txt(doc, 's', 7, WHITE, '—', cx, y + 27, 'center');
      y += 33;
    }
    if (y + 17.6 > CONTENT_BOTTOM) page();
    const fin = row.isFinancingInstallmentMonth;
    const taxa = fin ? (row.financingInstallment ?? 0) : row.constructionFee;
    const total = row.proSolutoPayment + taxa;
    const bg = fin ? FIN_BG : zebra % 2 === 0 ? WHITE : ZEBRA;
    zebra++;
    for (let c = 0; c < ncols; c++) {
      doc.setFillColor(...bg);
      doc.rect(cols[c], y, cols[c + 1] - cols[c], 17.6, 'FD');
    }
    const by = y + 11;
    txt(doc, 's', 7, TEXT, String(row.month), (cols[0] + cols[1]) / 2, by, 'center');
    txt(doc, 's', 7, TEXT, formatDateFull(row.date), (cols[1] + cols[2]) / 2, by, 'center');
    txt(doc, 's', 7, TEXT, money(row.proSolutoPayment), cols[3] - 5, by, 'right');
    if (direta) {
      // Parcela, Total e Obs.: sem taxa de obra, prestação de financiamento nem comprometimento.
      txt(doc, 's', 7, TEXT, formatCurrency(Math.round(row.proSolutoPayment * 100) / 100), cols[4] - 5, by, 'right');
    } else {
      txt(doc, 's', 7, TEXT, money(taxa), COLS[4] - 5, by, 'right');
      txt(doc, 's', 7, TEXT, formatCurrency(Math.round(total * 100) / 100), COLS[5] - 5, by, 'right');
      if (fin) txt(doc, 's', 6, TEXT, 'Prestação de financiamento', COLS[5] + 3, by - 0.5);
      const renda = data.totalFamilyIncome || 0;
      const comprometimento = renda > 0 && total > 0 ? `${((total / renda) * 100).toFixed(1).replace('.', ',')}%` : '—';
      txt(doc, 's', 7, TEXT, comprometimento, (COLS[6] + COLS[7]) / 2, by, 'center');
    }
    y += 17.6;
  }

  const foot = wrap(
    doc, 'r', 8,
    direta
      ? 'As parcelas, valores, prazos e índices de correção definitivos constarão exclusivamente da Promessa de Compra e Venda.'
      : 'A Taxa de Obra é um valor estimado baseado na evolução física da obra e na liberação de recursos pelo banco, podendo sofrer variações conforme o índice de correção (TR/IPCA) e o ritmo da construção.',
    445,
  );
  y += 17;
  foot.forEach((l, i) => txt(doc, 'r', 8, TEXT, l, 75, y + i * 10));
  return y + foot.length * 10;
}

// ════════════════════════════════════════
// "O que acontece a partir de agora?"
// ════════════════════════════════════════
function houseIcon(doc: jsPDF, cx: number, cy: number) {
  doc.setFillColor(...WHITE);
  doc.triangle(cx - 7, cy - 1, cx + 7, cy - 1, cx, cy - 8, 'F');
  doc.rect(cx - 5, cy - 1, 10, 8, 'F');
}
function buildingIcon(doc: jsPDF, cx: number, cy: number) {
  doc.setFillColor(...WHITE);
  doc.rect(cx - 5, cy - 8, 10, 15, 'F');
  doc.setFillColor(...BLUE_D);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) doc.rect(cx - 3.2 + c * 3.6, cy - 6 + r * 4.2, 2, 2.4, 'F');
}

function renderSteps(doc: jsPDF, startY: number, a: Assets, direta = false) {
  const steps = [
    ['Etapa 1: Proposta Formalizada!', 'Sua Carta Proposta foi enviada para a aprovação! Em poucos minutos teremos um retorno se o seu fluxo foi aprovado! O primeiro passo já foi dado!'],
    ['Etapa 2: Pagamento do Ato', 'Após a Carta Proposta aprovada e enviada, você receberá um boleto para pagamento do ato! Importante: Sua unidade só será bloqueada após a conclusão desta etapa!'],
    ['Etapa 3: Assinatura do Contrato', 'Em um prazo médio de 48hrs úteis o nosso time enviará o seu contrato através do email cadastrado!'],
    ['Etapa 4: Recebimento dos Boas Vindas', 'Em um prazo de até 48hrs úteis após a assinatura do contrato, você receberá uma mensagem através do Whatsapp de atendimento da Domma! É necessário que você responda essa mensagem, pois, dessa forma, você receberá o acesso ao seu portal do cliente, e, será nele que estará disponível o seu boleto para pagamento!'],
    [
      'Etapa 5: Início do Fluxo de Pagamento',
      direta
        ? 'Conforme planejado e acordado, as parcelas do saldo com a construtora estarão disponíveis mensalmente no seu aplicativo do Portal do Cliente Domma!'
        : 'Conforme planejado e acordado, suas parcelas de entrada estarão disponíveis mensalmente no seu aplicativo do Portal do Cliente Domma!',
    ],
    ['Etapa 6: A Jornada de Obra', 'Você poderá acompanhar a evolução da sua obra por fotos através do nosso site, ou por vídeo através do nosso canal do YouTube. Eles são postados uma vez ao mês!'],
    ['Etapa 7: Entrega das Chaves', 'O Grande dia!'],
  ];
  const laid = steps.map(([t, s]) => {
    const lines = wrap(doc, 'r', 6, s, 318);
    return { t, lines, h: Math.max(45, 26 + (lines.length - 1) * 8.5 + 8) };
  });
  const need = 76 + laid.reduce((s, l) => s + l.h + 2, 0);
  let y = startY + 27;
  if (y + need > 748) {
    newStdPage(doc, a);
    y = 127;
  }
  sectionTitle(doc, 'Informações importantes:', 88, y);
  y += 13;
  fillRR(doc, 103, y, 390, 28, 6, NAVY);
  txt(doc, 'b', 9, WHITE, 'O que acontece a partir de agora?', 298, y + 18, 'center');
  y += 37;

  laid.forEach((s, i) => {
    fillRR(doc, 149, y, 339, s.h, 5, i % 2 === 0 ? WHITE : STEP_ALT, PANEL_B, 0.57);
    const cy = y + s.h / 2;
    doc.setFillColor(...BLUE_D);
    doc.circle(123, cy, 16, 'F');
    txt(doc, 'b', 13, WHITE, String(i + 1), 123, cy + 4.6, 'center');
    if (i < laid.length - 1) {
      doc.setDrawColor(...PANEL_B);
      doc.setLineWidth(1.6);
      doc.line(123, cy + 18, 123, cy + s.h + 2 - 18 + 0.0);
    }
    txt(doc, 'b', 7, NAVY, s.t, 158, y + 14);
    s.lines.forEach((l, k) => txt(doc, 'r', 6, TEXT, l, 158, y + 26 + k * 8.5));
    y += s.h + 2;
  });
}

// ════════════════════════════════════════
// Prazos de obra
// ════════════════════════════════════════
const SX = 95, SW = 405, SR = 484;

function sectionCard(doc: jsPDF, top: number, bottom: number, title: string) {
  fillRR(doc, SX, top + 9, SW, bottom - top - 9, 6, WHITE, BORDER);
  pill(doc, SX, top, SW, 19, title);
}
function panel(doc: jsPDF, top: number, h: number) {
  fillRR(doc, 127, top, 341, h, 5, PANEL, PANEL_B, 0.57);
}

function renderConstruction(doc: jsPDF, a: Assets) {
  newStdPage(doc, a);
  sectionTitle(doc, 'Informações importantes:', 74, 127);

  // 1 — Construção
  let P = 146;
  sectionCard(doc, P, P + 171, 'A Construção do Seu Sonho: Prazos e Etapas');
  doc.setDrawColor(...PANEL_B);
  doc.setLineWidth(1);
  doc.line(147, P + 49, 441, P + 49);
  doc.setFillColor(...BLUE_D);
  doc.circle(134, P + 48.5, 13, 'F');
  houseIcon(doc, 134, P + 50);
  doc.circle(454, P + 48.5, 13, 'F');
  buildingIcon(doc, 454, P + 50);
  fillRR(doc, 236, P + 41, 124, 15, 7.5, BLUE_D);
  txt(doc, 'b', 6, WHITE, '1.095 dias (equivalente a 36 meses)', 298, P + 51, 'center');
  txt(doc, 's', 5, GRAY, 'Marco Inicial', 134, P + 75, 'center');
  txt(doc, 's', 5, GRAY, 'Conclusão da Obra', 454, P + 75, 'center');
  panel(doc, P + 89, 72);
  txt(doc, 'b', 7, NAVY, 'Período de Demanda Mínima:', 136, P + 102);
  const lab = (x: number, y: number, lines: string[]) => lines.forEach((l, i) => txt(doc, 'b', 6, NAVY, l, x, y + i * 7.6));
  txt(doc, 'r', 8, NAVY, '•', 136, P + 115);
  lab(143, P + 114, ['Duração:']);
  wrap(doc, 'r', 6, 'Prazo médio de 6 meses e máximo de 12 meses, contando a partir do lançamento do empreendimento.', 276)
    .forEach((l, i) => txt(doc, 'r', 6, TEXT, l, 184, P + 114 + i * 8));
  txt(doc, 'r', 8, NAVY, '•', 136, P + 137);
  lab(143, P + 136, ['Período de', 'Demanda', 'Mínima:']);
  wrap(doc, 'r', 6, 'Antes da iniciação da etapa de obras, é necessário o cumprimento da Demanda Mínima, que possui um prazo médio de 6 meses e um máximo de 12 meses, contando a partir do lançamento do empreendimento.', 276)
    .forEach((l, i) => txt(doc, 'r', 6, TEXT, l, 184, P + 136 + i * 8));

  // 2 — Tolerância
  P = 337;
  sectionCard(doc, P, P + 173, 'Flexibilidade no Cronograma: O Prazo de Tolerância');
  panel(doc, P + 39, 57);
  txt(doc, 'b', 6, NAVY, 'O contrato prevê a possibilidade de prorrogação da', 298, P + 55, 'center');
  txt(doc, 'b', 15, NAVY, '180 dias corridos', 298, P + 75, 'center');
  txt(doc, 'b', 6, BLUE_D, 'após prazo final de 36 meses', 298, P + 89, 'center');
  let y = P + 115;
  y = bullet(doc, 'Fundamento Legal:', 'Esta cláusula está alinhada com o Artigo 43-A da Lei de Incorporação Imobiliária.', 124, y, SR) + 8;
  y = bullet(doc, 'O Que Significa:', 'A incorporadora tem essa margem adicional para lidar com imprevistos na construção sem que isso configure um atraso passível de penalidade.', 124, y, SR) + 8;
  bullet(doc, 'Observação:', 'O prazo de tolerância pode ser estendido em situações de força maior (ex: pandemias, falta de materiais, etc.), conforme Cláusula 11.3.', 124, y, SR);

  // 3 — Atraso
  P = 531;
  sectionCard(doc, P, P + 178, 'Seus Direitos em Caso de Atraso na entrega');
  panel(doc, P + 33, 57);
  txt(doc, 'b', 6, BLUE_D, 'A indenização é devida se a entrega ultrapassar os', 298, P + 41, 'center');
  ['48 meses máximos (Considerando período de Obras +', 'Período de Demanda Mínima) + 180 dias de tolerância', '(Caso necessário)']
    .forEach((l, i) => txt(doc, 'b', 9, NAVY, l, 298, P + 55 + i * 11, 'center'));
  txt(doc, 'b', 6, GRAY, 'e desde que o atraso não tenha sido causado por você.', 298, P + 86, 'center');
  txt(doc, 'b', 8, NAVY, 'Penalidade para a Incorporadora (Cláusula 8.2.2):', 124, P + 105);
  y = P + 120;
  const bl: [string, string][] = [
    ['Valor:', 'Indenização de 1% do valor efetivamente pago por você à incorporadora.'],
    ['Frequência:', "Para cada mês de atraso, calculado 'pro rata die' (proporcional aos dias)."],
    ['Correção:', 'O valor é corrigido monetariamente.'],
    ['Período:', "A multa é devida até a data de expedição do 'Habite-se'."],
  ];
  bl.forEach(([l, t]) => { bullet(doc, l, t, 124, y, SR); y += 15; });
}

// ════════════════════════════════════════
// Desistência + Arrependimento
// ════════════════════════════════════════
function renderDesistencia(doc: jsPDF, a: Assets) {
  newStdPage(doc, a);
  sectionTitle(doc, 'Informações importantes:', 74, 127);

  let P = 146;
  sectionCard(doc, P, P + 194, 'Cenários de Desistência: Entenda as Consequências');
  txt(doc, 'b', 6, NAVY, 'Situação:', 124, P + 41);
  txt(doc, 'r', 6, TEXT, 'Desfazimento do contrato (distrato) ou rescisão por inadimplência da compradora.', 126, P + 52);
  txt(doc, 'b', 6, NAVY, 'Comissão de Corretagem:', 124, P + 67);
  wrap(doc, 'r', 6, 'Do valor pago por você, será deduzida a comissão de corretagem efetivamente paga + 50% do saldo remanescente', 350)
    .forEach((l, i) => txt(doc, 'r', 6, TEXT, l, 126, P + 79 + i * 8));
  panel(doc, P + 88, 34);
  txt(doc, 'b', 10, NAVY, 'Pena Convencional de 50% da quantia paga.', 298, P + 108, 'center');
  txt(doc, 'b', 6, NAVY, 'Por que 50%?', 124, P + 136);

  // Parágrafo com trecho em negrito sublinhado
  const px = 127, pw = 340, pitch = 8;
  const before = 'O empreendimento está submetido ao regime de ';
  const boldT = 'Patrimônio de Afetação.';
  const after = ' Isso significa que os recursos da obra são separados do patrimônio da incorporadora, protegendo a construção. A lei permite uma multa maior nesses casos (Lei 13.786/18).';
  let cx = px, cy = P + 148;
  setF(doc, 'r', 6);
  doc.setTextColor(...TEXT);
  const put = (s: string, bold: boolean) => {
    for (const word of s.split(/(\s+)/)) {
      if (!word) continue;
      setF(doc, bold ? 'b' : 'r', bold ? 7 : 6);
      const w = doc.getTextWidth(word);
      if (cx + w > px + pw && word.trim()) { cx = px; cy += pitch; }
      if (!(cx === px && !word.trim())) {
        doc.setTextColor(...(bold ? NAVY : TEXT));
        doc.text(word, cx, cy);
        if (bold && word.trim()) { doc.setDrawColor(...NAVY); doc.setLineWidth(0.4); doc.line(cx, cy + 1.2, cx + w, cy + 1.2); }
        cx += w;
      }
    }
  };
  put(before, false); put(boldT, true); put(after, false);
  cy += 14;
  txt(doc, 'b', 6, NAVY, 'Prazo para Restituição:', 127, cy);
  setF(doc, 'b', 6);
  const rx = 127 + doc.getTextWidth('Prazo para Restituição:') + 8;
  const r1 = wrap(doc, 'r', 6, 'O valor a ser restituído (após as deduções) será pago em até 30 dias após a expedição do Habite-se', 468 - rx);
  r1.forEach((l, i) => txt(doc, 'r', 6, TEXT, l, rx, cy + i * 8));

  // Arrependimento
  P = 368;
  sectionCard(doc, P, P + 208, 'Sua Janela de Reflexão: O Direito de Arrependimento');
  panel(doc, P + 33, 49);
  txt(doc, 'b', 6, NAVY, 'O que é?', 137, P + 44);
  wrap(doc, 'r', 6, 'Você tem o direito de se arrepender da compra no prazo de 7 dias corridos após a assinatura do contrato, caso ele tenha sido firmado em estandes de vendas ou fora da sede da incorporadora (conforme Art. 49 do Código de Defesa do Consumidor).', 322)
    .forEach((l, i) => txt(doc, 'r', 6, TEXT, l, 138, P + 55 + i * 8));
  txt(doc, 'b', 8, NAVY, 'Como Funciona?', 124, P + 97);
  let y = P + 110;
  y = bullet(doc, 'Reembolso:', 'Caso exerça esse direito, todos os valores pagos, inclusive comissão de corretagem, são devolvidos integralmente.', 124, y, SR) + 13;
  y = bullet(doc, 'Como Exercer:', 'Você deve comunicar a decisão pelos canais oficiais da incorporadora.', 124, y, SR) + 5;
  y = bullet(doc, 'Contato para Notificação:', '(21) 2466-1959', 124, y, SR) + 8;
  doc.setDrawColor(...GRAY);
  doc.setLineWidth(0.5);
  doc.line(116, y + 8, 484, y + 8);
  txt(doc, 'b', 7, NAVY, 'Importante:', 124, y + 26);
  wrap(doc, 'r', 7, 'Após os 7 dias, o contrato se torna irretratável, e as regras de desistência do slide anterior passam a valer.', 316)
    .forEach((l, i) => txt(doc, 'r', 7, TEXT, l, 168, y + 26 + i * 10));
}

// ════════════════════════════════════════
// Observações + assinaturas
// ════════════════════════════════════════
/**
 * Uma linha de assinatura por cliente, na ordem de assinatura. Sobre cada linha vai o
 * marcador invisível que o DocuSign usa para posicionar o campo de assinatura.
 * Devolve o y seguinte; abre página nova se o próximo bloco não couber.
 */
const ALTURA_BLOCO_ASSINATURA = 58;

function blocosDeAssinatura(
  doc: jsPDF,
  a: Assets,
  clientes: Client[],
  yInicial: number,
  marcador: (n: number) => string,
): number {
  let y = yInicial;
  clientesParaAssinar(clientes).forEach((c, i) => {
    if (y + ALTURA_BLOCO_ASSINATURA > CONTENT_BOTTOM) {
      newStdPage(doc, a);
      y = 127;
    }
    // Marcador: branco e minúsculo, logo acima da linha (invisível na página).
    txt(doc, 'r', 1, WHITE, marcador(i + 1), 98, y - 3);
    doc.setDrawColor(...GRAY);
    doc.setLineWidth(0.5);
    doc.line(98, y, 338, y);
    txt(doc, 's', 7, NAVY, c.full_name || '—', 98, y + 11);
    txt(doc, 'r', 7, TEXT, `CPF ${formatCPF(c.cpf || '')}`, 98, y + 21);
    y += ALTURA_BLOCO_ASSINATURA;
  });
  return y;
}

function renderObservacoes(doc: jsPDF, a: Assets, clientes: Client[], direta = false) {
  newStdPage(doc, a);
  sectionTitle(doc, 'Observações:', 74, 127);
  fillRR(doc, 76, 144, 444, 19, 6, NAVY);
  txt(doc, 'b', 10, WHITE, 'O PROPONENTE COMPRADOR declara, para todos os fins de direito, que:', 98, 157);

  const itemsNormais = [
    'Tem plena ciência de que o presente documento possui natureza meramente preliminar e declaratória, não constituindo promessa de compra e venda, contrato definitivo ou qualquer obrigação de transferência de propriedade, a qual somente ocorrerá mediante a assinatura da Promessa de Compra e Venda ou instrumento definitivo equivalente;',
    'Reconhece que todas as condições comerciais, jurídicas e financeiras definitivas, incluindo valores, prazos, índices de correção, penalidades, hipóteses de rescisão, direitos e deveres das partes, estarão exclusivamente previstas na Promessa de Compra e Venda, a qual prevalecerá sobre qualquer informação anterior;',
    'Declara estar ciente de que os prazos informados neste momento possuem caráter estimativo e meramente previsional, podendo sofrer alterações em razão de fatores técnicos, administrativos, comerciais, legais ou de mercado, sendo que os prazos válidos e exigíveis serão aqueles expressamente previstos na Promessa de Compra e Venda;',
    'Declara ter sido informado e estar plenamente ciente da existência da taxa de obra, a qual poderá ser cobrada durante o período de construção do empreendimento, conforme previsto na legislação aplicável e no contrato definitivo;',
    'Reconhece que os valores da taxa de obra podem sofrer variações, em razão de fatores como evolução do saldo devedor, índices de atualização, cronograma físico-financeiro da obra e condições do financiamento à produção, não se tratando de valor fixo ou imutável;',
    'Declara ciência de que eventual aprovação de crédito imobiliário, condições de financiamento, taxas, prazos e valores dependem exclusivamente das instituições financeiras, não sendo garantidos pela incorporadora ou construtora;',
    'Reconhece que o presente instrumento tem por finalidade formalizar a intenção de compra, a reserva da unidade (após o pagamento do ato acordado) e a ciência das condições gerais do empreendimento, representando um compromisso de boa-fé entre as partes, sem, contudo, gerar obrigação definitiva de compra ou venda;',
    'Declara que recebeu as informações necessárias de forma clara e suficiente, tendo oportunidade de esclarecer dúvidas antes da assinatura do presente documento.',
  ];
  // Venda Direta: os itens sobre taxa de obra (d, e) e crédito imobiliário (f) não se aplicam.
  const itemsDireta = [
    'Declara estar ciente de que a presente é uma Venda Direta, realizada sem financiamento, subsídio ou utilização de FGTS, sendo o pagamento feito diretamente à incorporadora, mediante ato mínimo de 40% (quarenta por cento) do valor de venda final, após o desconto, e parcelamento do saldo remanescente conforme o fluxo de pagamento apresentado;',
    'Reconhece que as parcelas, valores, prazos, índices de correção e demais condições do parcelamento direto com a construtora serão exclusivamente aquelas previstas na Promessa de Compra e Venda;',
    'Declara ciência de que a ausência de financiamento bancário não o exime do cumprimento do fluxo de pagamento acordado, aplicando-se, em caso de inadimplemento ou desfazimento, o previsto no contrato definitivo e na legislação aplicável;',
  ];
  const items = direta
    ? [...itemsNormais.slice(0, 3), ...itemsDireta, ...itemsNormais.slice(6)]
    : itemsNormais;
  const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const laid = items.map(t => wrap(doc, 'r', 6, t, 388));
  const cardH = 19 + laid.reduce((s, l) => s + l.length * 8 + 8, 0) + 8;
  fillRR(doc, 74, 172, 446, cardH, 6, ZEBRA, BORDER);
  let y = 191;
  laid.forEach((lines, i) => {
    txt(doc, 'r', 6, TEXT, `${letters[i]}.`, 97, y);
    justify(doc, lines, 115, y, 388, 8, 'r', 6, TEXT);
    y += lines.length * 8 + 8;
  });

  // Assinatura dos clientes (só eles assinam). Fica abaixo do cartão de declarações.
  let ya = 172 + cardH + 30;
  if (ya + ALTURA_BLOCO_ASSINATURA > CONTENT_BOTTOM) {
    newStdPage(doc, a);
    ya = 127;
  }
  sectionTitle(doc, clientes.length > 1 ? 'Assinatura dos clientes:' : 'Assinatura do cliente:', 74, ya);
  blocosDeAssinatura(doc, a, clientes, ya + 34, marcadorAssinatura);
}

/** Parágrafo com trechos em negrito, justificado. Devolve o y seguinte. */
function paragrafoRico(
  doc: jsPDF, numero: string, trechos: { texto: string; negrito?: boolean }[],
  x: number, y: number, w: number, pitch: number, size = 7,
): number {
  type Peca = { s: string; b: boolean };
  // Unidade = palavra (ou palavra colada em pontuação de outro trecho, como "PCV" + ",").
  const unidades: Peca[][] = [[{ s: numero, b: true }]];
  let anteriorTerminaEmEspaco = true;
  trechos.forEach((t) => {
    // Só cola no trecho anterior quando não há espaço entre os dois (ex.: "PCV" + ", com").
    const colaNoAnterior = !anteriorTerminaEmEspaco && !/^\s/.test(t.texto);
    t.texto.split(/\s+/).filter(Boolean).forEach((palavra, i) => {
      const peca = { s: palavra, b: !!t.negrito };
      if (i === 0 && colaNoAnterior && unidades.length > 1) unidades[unidades.length - 1].push(peca);
      else unidades.push([peca]);
    });
    anteriorTerminaEmEspaco = /\s$/.test(t.texto);
  });
  const larg = (u: Peca[]) => u.reduce((s, p) => { setF(doc, p.b ? 'b' : 'r', size); return s + doc.getTextWidth(p.s); }, 0);
  const linhas: Peca[][][] = [[]];
  let usado = 0;
  setF(doc, 'r', size);
  const espaco = doc.getTextWidth(' ');
  unidades.forEach((u) => {
    const wu = larg(u);
    const atual = linhas[linhas.length - 1];
    if (atual.length && usado + espaco + wu > w) { linhas.push([u]); usado = wu; }
    else { usado += (atual.length ? espaco : 0) + wu; atual.push(u); }
  });
  linhas.forEach((linha, li) => {
    const ultima = li === linhas.length - 1;
    const soma = linha.reduce((s, u) => s + larg(u), 0);
    const gap = ultima || linha.length < 2 ? espaco : (w - soma) / (linha.length - 1);
    let cx = x;
    linha.forEach((u) => {
      u.forEach((p) => {
        txt(doc, p.b ? 'b' : 'r', size, p.b ? NAVY : TEXT, p.s, cx, y + li * pitch);
        cx += doc.getTextWidth(p.s);
      });
      cx += gap;
    });
  });
  return y + linhas.length * pitch;
}

// ════════════════════════════════════════
// Termo de ciência de pendências documentais (Venda Futura)
// Texto validado pela assessoria jurídica: ver termoVendaFutura.ts.
// ════════════════════════════════════════
function renderTermoVendaFutura(doc: jsPDF, data: PdfData, a: Assets) {
  const termo = montarTermoVendaFutura({
    clientes: data.clients.map((c) => ({ nome: c.full_name, cpf: c.cpf })),
    empreendimento: data.property.empreendimento_name || '',
    bloco: data.property.block || '',
    unidade: data.property.unit || '',
    pendencias: pendenciasDoPdf(data),
    detalhe: detalheDoPdf(data),
  });

  const X = 98;
  const W = 388;
  const PITCH = 9;
  const FIM = X + W;
  let y = 0;
  const novaPagina = () => {
    newStdPage(doc, a);
    y = 127;
  };

  newStdPage(doc, a);
  fillRR(doc, 76, 127, 444, 22, 6, NAVY);
  const titulo = fit(doc, 'b', 8.5, termo.titulo, 424);
  txt(doc, 'b', titulo.size, WHITE, titulo.s, 298, 141.5, 'center');
  y = 172;

  // Campo de identificação: rótulo em negrito e valor sobre a linha.
  const campo = (rotulo: string, valor: string, x: number, yy: number, linha: number): number => {
    txt(doc, 'b', 7, NAVY, rotulo, x, yy);
    const lx = x + doc.getTextWidth(rotulo) + 4;
    if (valor) txt(doc, 'r', 7, TEXT, valor, lx + 2, yy - 1);
    doc.setDrawColor(...GRAY);
    doc.setLineWidth(0.5);
    doc.line(lx, yy + 1.5, lx + linha, yy + 1.5);
    return lx + linha;
  };

  txt(doc, 'b', 7, NAVY, 'COMPRADOR(A):', X, y);
  y += 16;
  termo.compradores.forEach((c) => {
    if (y + 40 > CONTENT_BOTTOM) novaPagina();
    campo('NOME:', c.nome, X, y, 250);
    y += 16;
    campo('CPF nº', c.cpf, X, y, 110);
    y += 16;
  });
  const fimApto = campo('UNIDADE: APTO', termo.unidade, X, y, 46);
  campo('DO BLOCO', termo.bloco, fimApto + 8, y, 46);
  y += 16;
  campo('EMPREENDIMENTO:', termo.empreendimento, X, y, 230);
  y += 22;

  y = paragrafoRico(doc, termo.abertura.numero, termo.abertura.trechos, X, y, W, PITCH) + 6;

  // Tabela de pendências (6 linhas, como no documento).
  const COLS = [20, 150, 130, 88];
  const ALT = 15;
  const colX = COLS.reduce<number[]>((acc, w, i) => [...acc, (acc[i] ?? X) + w], [X]);
  const linhaTabela = (cells: string[], alturaY: number, cab: boolean) => {
    if (cab) fillRR(doc, X, alturaY, W, ALT, 0, ZEBRA);
    doc.setDrawColor(...GRAY);
    doc.setLineWidth(0.5);
    doc.rect(X, alturaY, W, ALT);
    cells.forEach((c, i) => {
      if (i > 0) doc.line(colX[i], alturaY, colX[i], alturaY + ALT);
      const centro = cab || i === 0;
      const f = fit(doc, cab ? 'b' : 'r', 7, c, COLS[i] - 8);
      txt(doc, cab ? 'b' : 'r', f.size, cab ? NAVY : TEXT, f.s, centro ? colX[i] + COLS[i] / 2 : colX[i] + 4, alturaY + ALT / 2 + 2.4, centro ? 'center' : 'left');
    });
  };
  if (y + ALT * (termo.linhas.length + 1) + 90 > CONTENT_BOTTOM) novaPagina();
  linhaTabela([...termo.cabecalhoTabela], y, true);
  y += ALT;
  termo.linhas.forEach((l) => {
    linhaTabela([l.numero, l.pendencia, l.providencia, l.prazo], y, false);
    y += ALT;
  });
  y += 12;

  termo.clausulas.forEach((c) => {
    y = paragrafoRico(doc, c.numero, c.trechos, X, y, W, PITCH) + 5;
  });

  txt(doc, 'r', 7, TEXT, termo.local, FIM, y + 14, 'right');
  y += 38;

  // Assinaturas: só os proponentes (marcador invisível para o DocuSign).
  const bloco = (rotulo: string, marcador?: string, nome?: string, cpf?: string) => {
    if (y + 44 > CONTENT_BOTTOM) novaPagina();
    if (marcador) txt(doc, 'r', 1, WHITE, marcador, X, y - 3);
    doc.setDrawColor(...GRAY);
    doc.setLineWidth(0.5);
    doc.line(X, y, X + 240, y);
    txt(doc, 'b', 7, NAVY, rotulo, X, y + 12);
    if (nome) txt(doc, 'r', 6.5, TEXT, `${nome}${cpf ? ` — CPF ${cpf}` : ''}`, X, y + 22);
    y += nome ? 50 : 42;
  };
  clientesParaAssinar(data.clients).forEach((c, i) => {
    bloco(termo.assinaturaComprador, marcadorTermo(i + 1), c.full_name || '', formatCPF(c.cpf || ''));
  });
}

// ════════════════════════════════════════
// EXPORT
// ════════════════════════════════════════
/** Logos do cabeçalho, no formato que pageChrome espera. Compartilhado com os outros PDFs. */
export async function carregarAssetsPdf(): Promise<Assets> {
  const [logoWide, logoSymbol] = await Promise.all([loadImageAsBase64(logoWideUrl), loadImageAsBase64(logoSymbolUrl)]);
  return { logoWide, logoSymbol };
}

/** Senha do dono do PDF da prévia: aleatória a cada geração e nunca guardada. */
function senhaAleatoriaDoDono(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Monta o PDF da intenção (sem salvar). Devolve o documento e o nome do arquivo. */
async function montarPdfIntencao(
  dados: PdfData,
  watermarkPedida?: boolean,
): Promise<{ doc: jsPDF; nomeArquivo: string; watermark: boolean }> {
  let watermark = !!watermarkPedida;
  if (!watermark && dados.simulationId && await simulacaoFoiCancelada(dados.simulationId)) watermark = true;
  const data: PdfData = dados.pix !== undefined ? dados : { ...dados, pix: await buscarPixDoEmpreendimento(dados.property) };
  const assets = await carregarAssetsPdf();

  // Prévia com marca d'água: PDF criptografado, sem permissão para alterar nem copiar.
  // A senha do dono é aleatória e não é guardada. Editores e IA ainda podem remover a
  // marca; a criptografia só impede que leitores comuns aceitem a edição.
  const doc = new jsPDF({
    unit: 'pt',
    format: 'a4',
    ...(watermark ? { encryption: { ownerPassword: senhaAleatoriaDoDono(), userPermissions: ['print'] as const } } : {}),
  });
  await registerFonts(doc);

  const tipo = tipoDoPdf(data);
  renderCover(doc, data, assets);
  const afterFlow = renderFlow(doc, data, assets);
  renderSteps(doc, afterFlow, assets, tipo === 'direta');
  renderConstruction(doc, assets);
  renderDesistencia(doc, assets);
  renderObservacoes(doc, assets, data.clients, tipo === 'direta');
  if (tipo === 'futura') renderTermoVendaFutura(doc, data, assets);

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    addFooter(doc, p, total);
  }

  if (watermark) {
    for (let i = 1; i <= total; i++) {
      doc.setPage(i);
      doc.setGState(doc.GState({ opacity: 0.15 }));
      doc.setTextColor(120, 120, 120);
      doc.setFont(FAMILY.b, 'normal');
      // Tamanho pelo texto: a linha mais larga precisa caber na diagonal da página sem cortar.
      // Com 45°, a folga útil em cada lado do centro é de ~356 pt; 640 pt de largura deixa margem.
      const LARGURA_MAXIMA = 640;
      doc.setFontSize(100);
      const larguraAt100 = doc.getTextWidth('CÓPIA NÃO');
      const tamanho = Math.min(100, (100 * LARGURA_MAXIMA) / larguraAt100);
      doc.setFontSize(tamanho);
      // Duas linhas na diagonal, com o centro do bloco exatamente no centro da página.
      // Cada linha tem a própria âncora: deslocada meia altura para cima-esquerda (1ª) e
      // baixo-direita (2ª), em vez de começar a 2ª linha a partir do centro.
      const alturaLinha = tamanho * 1.15;
      const deslocamento = (alturaLinha / 2) * Math.SQRT1_2;
      doc.text('CÓPIA NÃO', PW / 2 - deslocamento, PH / 2 - deslocamento, { angle: 45, align: 'center' });
      doc.text('OFICIAL', PW / 2 + deslocamento, PH / 2 + deslocamento, { angle: 45, align: 'center' });
      doc.setGState(doc.GState({ opacity: 1 }));
    }
  } else {
    doc.setPage(1);
    doc.addImage(seloAprovadoUrl, 'PNG', 487, 114, 48, 48);
  }

  const clientName = (data.clients.find(c => c.isMainProponent) || data.clients[0])?.full_name?.replace(/\s+/g, '_') || 'cliente';
  const fileDate = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }).split('/').reverse().join('-');
  return { doc, nomeArquivo: `proposta_compra_${clientName}_${fileDate}${watermark ? '_previa' : ''}.pdf`, watermark };
}

export async function generatePaymentFlowPdf(dados: PdfData, watermark?: boolean): Promise<void> {
  const { doc, nomeArquivo } = await montarPdfIntencao(dados, watermark);
  doc.save(nomeArquivo);
}

/**
 * O mesmo PDF da intenção, numa URL temporária para abrir na tela sem baixar. Quem chama
 * libera a URL com URL.revokeObjectURL quando fechar.
 */
export async function gerarPdfIntencaoUrl(dados: PdfData, watermark?: boolean): Promise<string> {
  const { doc } = await montarPdfIntencao(dados, watermark);
  return URL.createObjectURL(doc.output('blob'));
}

/**
 * PDF OFICIAL da intenção em base64, para enviar à assinatura eletrônica. Nunca leva a
 * marca "CÓPIA NÃO OFICIAL": simulação cancelada não pode ser enviada.
 */
export async function gerarPdfIntencaoBase64(dados: PdfData): Promise<{ base64: string; nomeArquivo: string }> {
  const { doc, nomeArquivo, watermark } = await montarPdfIntencao(dados, false);
  if (watermark) throw new Error('Esta simulação foi cancelada e não pode ser enviada para assinatura.');
  const base64 = doc.output('datauristring').split(',')[1] ?? '';
  return { base64, nomeArquivo };
}
