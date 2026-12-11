export type Cell = string | number | boolean | Date | null | undefined;

export interface ParsedTable {
  rows: Cell[][];
  format: string;
  encoding: string;
}

export class UnsupportedFileError extends Error {}

const SPREADSHEET_EXT = ['xlsx', 'xlsm', 'xlsb', 'xls', 'xltx', 'xlt', 'ods', 'fods', 'numbers', 'dif', 'slk', 'sylk', 'prn', 'wk1', 'wk3', 'wks', 'et', 'uos'];
const DATA_EXT = ['csv', 'tsv', 'tab', 'txt', 'dat', 'psv', 'json', 'jsonl', 'ndjson', 'xml', 'html', 'htm', ...SPREADSHEET_EXT];

function ext(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

const startsWith = (u8: Uint8Array, sig: number[]) => sig.every((b, i) => u8[i] === b);

async function inflate(u8: Uint8Array, format: 'gzip' | 'deflate-raw'): Promise<Uint8Array> {
  const stream = new Blob([u8 as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

interface ZipEntry { name: string; method: number; csize: number; offset: number }

function readZipEntries(u8: Uint8Array): ZipEntry[] {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new UnsupportedFileError('The archive could not be read.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const offset = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    out.push({ name, method, csize, offset });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

async function readZipEntry(u8: Uint8Array, e: ZipEntry): Promise<Uint8Array> {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const nlen = dv.getUint16(e.offset + 26, true);
  const elen = dv.getUint16(e.offset + 28, true);
  const start = e.offset + 30 + nlen + elen;
  const raw = u8.subarray(start, start + e.csize);
  if (e.method === 0) return raw;
  if (e.method === 8) return inflate(raw, 'deflate-raw');
  throw new UnsupportedFileError('This archive uses an unsupported compression method.');
}

function decodeText(u8: Uint8Array): { text: string; encoding: string } {
  if (u8[0] === 0xff && u8[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(u8.subarray(2)), encoding: 'UTF-16' };
  if (u8[0] === 0xfe && u8[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(u8.subarray(2)), encoding: 'UTF-16' };
  if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), encoding: 'UTF-8' };
  // UTF-16 without BOM: many zero bytes in the first chunk
  let zeros = 0;
  const probe = Math.min(u8.length, 400);
  for (let i = 0; i < probe; i++) if (u8[i] === 0) zeros++;
  if (probe > 20 && zeros > probe * 0.3) {
    const le = u8[1] === 0;
    return { text: new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(u8), encoding: 'UTF-16' };
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), encoding: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(u8), encoding: 'Windows-1252' };
  }
}

function isUtf16(u8: Uint8Array): boolean {
  if ((u8[0] === 0xff && u8[1] === 0xfe) || (u8[0] === 0xfe && u8[1] === 0xff)) return true;
  const probe = Math.min(u8.length, 400);
  if (probe < 20) return false;
  let evenZeros = 0, oddZeros = 0;
  for (let i = 0; i < probe; i++) {
    if (u8[i] === 0) { if (i % 2) oddZeros++; else evenZeros++; }
  }
  return (oddZeros > probe * 0.3 && evenZeros === 0) || (evenZeros > probe * 0.3 && oddZeros === 0);
}

function looksBinary(u8: Uint8Array): boolean {
  if (isUtf16(u8)) return false;
  const probe = Math.min(u8.length, 2000);
  let bad = 0;
  for (let i = 0; i < probe; i++) {
    const b = u8[i];
    if (b === 0 || (b < 9) || (b > 13 && b < 32)) bad++;
  }
  return bad > probe * 0.05;
}

// ---------- delimited text ----------

function detectDelimiter(text: string): string {
  const lines = text.split(/\r\n|\n|\r/).filter(l => l.trim().length).slice(0, 25);
  const cands = [',', ';', '\t', '|'];
  let best = ',';
  let bestScore = -1;
  for (const d of cands) {
    const counts = lines.map(l => {
      let c = 0;
      let q = false;
      for (let i = 0; i < l.length; i++) {
        const ch = l[i];
        if (ch === '"') q = !q;
        else if (!q && ch === d) c++;
      }
      return c;
    });
    if (!counts.length || counts[0] === 0) continue;
    const first = counts[0];
    const consistent = counts.filter(c => c === first).length / counts.length;
    const score = consistent * 100 + Math.min(first, 20);
    if (score > bestScore) { bestScore = score; best = d; }
  }
  if (bestScore < 0 && lines.length) {
    // whitespace separated fallback
    return /\s{2,}/.test(lines[0]) ? '  ' : ',';
  }
  return best;
}

export function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  if (delim === '  ') {
    for (const l of text.split(/\r\n|\n|\r/)) if (l.trim()) rows.push(l.trim().split(/\s{2,}/));
    return rows;
  }
  const n = text.length;
  let i = 0;
  let field = '';
  let row: string[] = [];
  let inQ = false;
  while (i < n) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"' && field === '') { inQ = true; i++; continue; }
    if (ch === delim) { row.push(field); field = ''; i++; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0].trim() !== '') rows.push(row);
      row = []; i++; continue;
    }
    field += ch; i++;
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.length > 1 || row[0].trim() !== '') rows.push(row);
  }
  return rows;
}

// ---------- JSON ----------

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function flatten(obj: Record<string, unknown>, prefix = '', out: Record<string, unknown> = {}, depth = 0): Record<string, unknown> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isRecord(v) && depth < 2) flatten(v, key, out, depth + 1);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

function recordsToRows(records: Record<string, unknown>[]): Cell[][] {
  const flat = records.map(r => flatten(r));
  const headers: string[] = [];
  const seen = new Set<string>();
  for (const r of flat.slice(0, 500)) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); headers.push(k); }
  const rows: Cell[][] = [headers];
  for (const r of flat) rows.push(headers.map(h => (r[h] ?? null) as Cell));
  return rows;
}

function findRecords(node: unknown, depth = 0): Cell[][] | null {
  if (depth > 6) return null;
  if (Array.isArray(node)) {
    if (node.length && node.every(isRecord)) return recordsToRows(node as Record<string, unknown>[]);
    if (node.length && node.every(Array.isArray)) return node as Cell[][];
    let best: Cell[][] | null = null;
    for (const c of node) {
      const f = findRecords(c, depth + 1);
      if (f && (!best || f.length > best.length)) best = f;
    }
    return best;
  }
  if (isRecord(node)) {
    const vals = Object.values(node);
    // columnar layout: { col: [..], col2: [..] }
    if (vals.length && vals.every(Array.isArray) && new Set(vals.map(v => (v as unknown[]).length)).size === 1 && (vals[0] as unknown[]).length && !vals.some(v => (v as unknown[]).some(isRecord))) {
      const keys = Object.keys(node);
      const len = (vals[0] as unknown[]).length;
      const rows: Cell[][] = [keys];
      for (let i = 0; i < len; i++) rows.push(keys.map(k => ((node as Record<string, unknown[]>)[k][i] ?? null) as Cell));
      return rows;
    }
    // object keyed by id: { "1": {...}, "2": {...} }
    if (vals.length > 1 && vals.every(isRecord)) return recordsToRows(vals as Record<string, unknown>[]);
    let best: Cell[][] | null = null;
    for (const c of vals) {
      const f = findRecords(c, depth + 1);
      if (f && (!best || f.length > best.length)) best = f;
    }
    return best;
  }
  return null;
}

function parseJson(text: string): Cell[][] {
  const trimmed = text.trim();
  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split(/\r\n|\n|\r/).filter(l => l.trim());
    const recs: unknown[] = [];
    for (const l of lines) {
      try { recs.push(JSON.parse(l.replace(/,\s*$/, ''))); } catch { throw new UnsupportedFileError('The JSON in this file could not be read.'); }
    }
    data = recs;
  }
  const rows = findRecords(data);
  if (!rows || rows.length < 1) throw new UnsupportedFileError('No table of records was found in this JSON file.');
  return rows;
}

// ---------- XML ----------

function parseXml(text: string): Cell[][] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new UnsupportedFileError('The XML in this file could not be read.');
  let best: { els: Element[]; score: number } | null = null;
  const visit = (el: Element) => {
    const groups = new Map<string, Element[]>();
    for (const c of Array.from(el.children)) {
      const arr = groups.get(c.tagName) ?? [];
      arr.push(c);
      groups.set(c.tagName, arr);
    }
    for (const arr of groups.values()) {
      if (arr.length >= 2) {
        const sample = arr[0];
        const width = sample.children.length + sample.attributes.length;
        const score = arr.length * Math.max(width, 1);
        if (width >= 2 && (!best || score > best.score)) best = { els: arr, score };
      }
    }
    for (const c of Array.from(el.children)) visit(c);
  };
  visit(doc.documentElement);
  const picked = best as { els: Element[]; score: number } | null;
  if (!picked) throw new UnsupportedFileError('No repeating records were found in this XML file.');
  const recs = picked.els.map(el => {
    const r: Record<string, unknown> = {};
    for (const a of Array.from(el.attributes)) r[a.name] = a.value;
    for (const c of Array.from(el.children)) r[c.tagName] = c.textContent ?? '';
    return r;
  });
  return recordsToRows(recs);
}

// ---------- spreadsheets ----------

function findHeaderRow(rows: Cell[][]): number {
  const limit = Math.min(rows.length, 30);
  for (let i = 0; i < limit; i++) {
    const r = rows[i];
    const filled = r.filter(c => c !== null && c !== undefined && String(c).trim() !== '');
    if (filled.length < 2) continue;
    const strings = filled.filter(c => typeof c === 'string' && isNaN(Number(c)));
    if (strings.length >= Math.ceil(filled.length * 0.6)) return i;
  }
  return 0;
}

async function loadXlsx(): Promise<any> {
  const mod: any = await import('xlsx');
  return mod.default ?? mod;
}

const REQUIRED_HINTS = ['customer', 'invoice', 'price', 'quantity', 'qty', 'date'];

async function parseWorkbook(data: Uint8Array | string, isString: boolean): Promise<Cell[][]> {
  const XLSX = await loadXlsx();
  let wb: any;
  try {
    wb = XLSX.read(data, { type: isString ? 'string' : 'array', cellDates: false, raw: true, dense: false });
  } catch {
    throw new UnsupportedFileError('This spreadsheet could not be opened.');
  }
  let best: { rows: Cell[][]; score: number } | null = null;
  for (const sn of wb.SheetNames) {
    const ws = wb.Sheets[sn];
    if (!ws) continue;
    const rows: Cell[][] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    if (rows.length < 2) continue;
    const h = findHeaderRow(rows);
    const sliced = rows.slice(h);
    const headerText = sliced[0].map(c => String(c ?? '').toLowerCase()).join(' ');
    const hits = REQUIRED_HINTS.filter(x => headerText.includes(x)).length;
    const score = hits * 1_000_000 + sliced.length;
    if (!best || score > best.score) best = { rows: sliced, score };
  }
  if (!best) throw new UnsupportedFileError('No data was found in this file.');
  return best.rows;
}

// ---------- main ----------

export async function parseBytes(name: string, input: Uint8Array, depth = 0): Promise<ParsedTable> {
  let data = input;
  if (!data.length) throw new UnsupportedFileError('This file is empty.');
  const e = ext(name);

  if (startsWith(data, [0x1f, 0x8b])) {
    const inner = name.replace(/\.(gz|gzip)$/i, '');
    const out = await inflate(data, 'gzip');
    const r = await parseBytes(inner || name, out, depth + 1);
    return { ...r, format: r.format + ' (gzip)' };
  }

  if (startsWith(data, [0x50, 0x4b, 0x03, 0x04]) || startsWith(data, [0x50, 0x4b, 0x05, 0x06])) {
    const entries = readZipEntries(data);
    const names = entries.map(x => x.name);
    const isOffice = names.includes('[Content_Types].xml') || names.some(n => n.startsWith('xl/')) ;
    const isOds = names.includes('mimetype') && names.includes('content.xml');
    if (isOffice || isOds || SPREADSHEET_EXT.includes(e)) {
      const rows = await parseWorkbook(data, false);
      const fmt = isOds ? 'ODS' : e === 'xlsb' ? 'XLSB' : 'Excel workbook';
      return { rows, format: fmt, encoding: 'Binary' };
    }
    if (depth > 0) throw new UnsupportedFileError('Nested archives are not supported.');
    const candidates = entries
      .filter(x => !x.name.endsWith('/') && !x.name.startsWith('__MACOSX') && DATA_EXT.includes(ext(x.name)))
      .sort((a, b) => b.csize - a.csize);
    if (!candidates.length) throw new UnsupportedFileError('No data file was found inside this archive.');
    const bytes = await readZipEntry(data, candidates[0]);
    const r = await parseBytes(candidates[0].name, bytes, depth + 1);
    return { ...r, format: r.format + ' (zip)' };
  }

  if (startsWith(data, [0xd0, 0xcf, 0x11, 0xe0])) {
    return { rows: await parseWorkbook(data, false), format: 'Excel 97-2003', encoding: 'Binary' };
  }
  if (startsWith(data, [0x25, 0x50, 0x44, 0x46])) throw new UnsupportedFileError('PDF files cannot be analysed. Export the data as CSV or Excel.');
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47]) || startsWith(data, [0xff, 0xd8, 0xff]) || startsWith(data, [0x47, 0x49, 0x46])) {
    throw new UnsupportedFileError('Images cannot be analysed. Upload a file that contains rows of sales data.');
  }
  if (startsWith(data, [0x50, 0x41, 0x52, 0x31])) throw new UnsupportedFileError('Parquet files are not supported yet. Export the data as CSV or Excel.');

  if (['xlsx', 'xlsm', 'xlsb', 'xls', 'ods', 'numbers'].includes(e) && looksBinary(data)) {
    return { rows: await parseWorkbook(data, false), format: e.toUpperCase(), encoding: 'Binary' };
  }
  if (looksBinary(data)) {
    // last resort: let the spreadsheet engine try legacy binary formats
    try {
      return { rows: await parseWorkbook(data, false), format: 'Spreadsheet', encoding: 'Binary' };
    } catch {
      throw new UnsupportedFileError('This file type is not supported. Use CSV, TSV, TXT, JSON, XML, Excel or ODS.');
    }
  }

  const { text, encoding } = decodeText(data);
  const first = text.replace(/^\s+/, '').charAt(0);
  const lower = text.slice(0, 2000).toLowerCase();

  if ((first === '{' || first === '[') && e !== 'csv' && e !== 'tsv') {
    try {
      return { rows: parseJson(text), format: e === 'jsonl' || e === 'ndjson' ? 'JSON Lines' : 'JSON', encoding };
    } catch (err) {
      if (e === 'json' || e === 'jsonl' || e === 'ndjson') throw err;
    }
  }
  if (first === '<') {
    if (lower.includes('<table')) {
      return { rows: await parseWorkbook(text, true), format: 'HTML table', encoding };
    }
    if (lower.includes('urn:schemas-microsoft-com:office:spreadsheet')) {
      return { rows: await parseWorkbook(text, true), format: 'Excel XML', encoding };
    }
    return { rows: parseXml(text), format: 'XML', encoding };
  }

  const delim = detectDelimiter(text);
  const rows = parseDelimited(text, delim);
  if (rows.length < 2) throw new UnsupportedFileError('No rows of data were found in this file.');
  const names: Record<string, string> = { ',': 'CSV', ';': 'CSV (semicolon)', '\t': 'TSV', '|': 'Pipe-delimited text', '  ': 'Text table' };
  return { rows, format: names[delim] ?? 'CSV', encoding };
}

export async function parseFile(file: File): Promise<ParsedTable> {
  const buf = new Uint8Array(await file.arrayBuffer());
  return parseBytes(file.name, buf);
}
