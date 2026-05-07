import * as XLSX from 'xlsx';

export interface LinhaImport {
  bloco: string;
  unidade: string;
  valor_venda: number;
}

export interface ResultadoImport {
  validas: LinhaImport[];
  invalidas: { linha: number; motivo: string; raw: any }[];
}

const HEADER_ALIASES: Record<string, string> = {
  bloco: 'bloco',
  block: 'bloco',
  lote: 'bloco',
  unidade: 'unidade',
  unit: 'unidade',
  apto: 'unidade',
  apartamento: 'unidade',
  numero: 'unidade',
  valor: 'valor_venda',
  valor_venda: 'valor_venda',
  preco: 'valor_venda',
  price: 'valor_venda',
};

function parseValor(v: any): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  const s = String(v).trim().replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function normalizeRow(row: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    const key = HEADER_ALIASES[String(k).trim().toLowerCase()];
    if (key) out[key] = v;
  }
  return out;
}

function parseCSV(text: string): Record<string, any>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const sep = lines[0].includes(';') ? ';' : ',';
  const split = (line: string) => {
    const out: string[] = [];
    let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { q = !q; continue; }
      if (c === sep && !q) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const headers = split(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((l) => {
    const cols = split(l);
    const row: Record<string, any> = {};
    headers.forEach((h, i) => { row[h] = cols[i] ?? ''; });
    return row;
  });
}

export async function lerArquivoValores(file: File): Promise<Record<string, any>[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv')) {
    const text = await file.text();
    return parseCSV(text);
  }
  // xlsx / xls
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '', raw: true });
}

export function validarLinhas(rows: Record<string, any>[]): ResultadoImport {
  const validas: LinhaImport[] = [];
  const invalidas: ResultadoImport['invalidas'] = [];
  rows.forEach((raw, idx) => {
    const r = normalizeRow(raw);
    const bloco = String(r.bloco ?? '').trim();
    const unidade = String(r.unidade ?? '').trim();
    const valor = parseValor(r.valor_venda);
    if (!bloco || !unidade) {
      invalidas.push({ linha: idx + 2, motivo: 'bloco/unidade ausentes', raw });
      return;
    }
    if (valor == null || valor < 0) {
      invalidas.push({ linha: idx + 2, motivo: 'valor inválido', raw });
      return;
    }
    validas.push({ bloco, unidade, valor_venda: valor });
  });
  return { validas, invalidas };
}

export function gerarTemplate(format: 'csv' | 'xlsx') {
  const headers = ['bloco', 'unidade', 'valor_venda'];
  const sample = [
    { bloco: 'BL 01', unidade: '101', valor_venda: 250000 },
    { bloco: 'BL 01', unidade: '102', valor_venda: 265000 },
  ];
  if (format === 'csv') {
    const csv = [headers.join(','), ...sample.map((r) => `${r.bloco},${r.unidade},${r.valor_venda}`)].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    download(blob, 'template-valores.csv');
  } else {
    const ws = XLSX.utils.json_to_sheet(sample, { header: headers });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'valores');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    download(blob, 'template-valores.xlsx');
  }
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
