import { Cell } from './file-parser';
import { REQUIRED_COLUMNS, ValidationIssue, ValidationReport } from './models';

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '');

const ALIASES: Record<string, string[]> = {
  InvoiceNo: ['invoiceno', 'invoicenumber', 'invoiceid', 'invoice', 'orderid', 'orderno', 'ordernumber', 'order', 'transactionid', 'transactionno', 'transaction', 'receipt', 'receiptno', 'receiptid', 'billno', 'billnumber', 'salesid', 'salesorder', 'basketid'],
  InvoiceDate: ['invoicedate', 'orderdate', 'transactiondate', 'purchasedate', 'saledate', 'salesdate', 'date', 'datetime', 'timestamp', 'createdat', 'invoicetime', 'orderdatetime', 'purchasetime', 'time'],
  Quantity: ['quantity', 'qty', 'quantitysold', 'units', 'unitssold', 'itemsqty', 'orderquantity', 'count'],
  UnitPrice: ['unitprice', 'priceperunit', 'price', 'unitcost', 'sellingprice', 'itemprice', 'saleprice', 'rate', 'unitamount'],
  CustomerID: ['customerid', 'customerno', 'customernumber', 'customer', 'custid', 'clientid', 'client', 'userid', 'user', 'buyerid', 'memberid', 'accountid', 'customercode'],
  StockCode: ['stockcode', 'sku', 'productid', 'productcode', 'itemcode', 'itemid', 'article'],
  Description: ['description', 'productname', 'product', 'itemname', 'item', 'details'],
  Country: ['country', 'region', 'market', 'countryname'],
};

export type Mapping = Record<string, number>;

export function mapColumns(headers: Cell[]): Mapping {
  const normed = headers.map(norm);
  const used = new Set<number>();
  const mapping: Mapping = {};
  // exact matches first, in alias priority order
  for (const [canon, aliases] of Object.entries(ALIASES)) {
    for (const a of aliases) {
      const idx = normed.findIndex((h, i) => h === a && !used.has(i));
      if (idx >= 0) { mapping[canon] = idx; used.add(idx); break; }
    }
  }
  // loose matches for the required ones
  for (const canon of REQUIRED_COLUMNS) {
    if (canon in mapping) continue;
    const aliases = ALIASES[canon].filter(a => a.length >= 5);
    const idx = normed.findIndex((h, i) => !used.has(i) && aliases.some(a => h.startsWith(a) || h.endsWith(a)));
    if (idx >= 0) { mapping[canon] = idx; used.add(idx); }
  }
  return mapping;
}

export function parseNumber(v: Cell): number {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined || typeof v === 'boolean') return NaN;
  if (v instanceof Date) return NaN;
  let s = String(v).trim();
  if (!s) return NaN;
  s = s.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) - 0x06f0));
  s = s.replace(/\u066b/g, '.').replace(/\u066c/g, ',');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[^0-9.,\-+eE]/g, '');
  if (!/[0-9]/.test(s)) return NaN;
  const hasC = s.includes(',');
  const hasD = s.includes('.');
  if (hasC && hasD) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasC) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  }
  const n = Number(s);
  return isFinite(n) ? (neg ? -n : n) : NaN;
}

export type DateOrder = 'dmy' | 'mdy';

export function detectDateOrder(values: Cell[]): DateOrder {
  let aOver = false;
  let bOver = false;
  const re = /^\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== 'string') continue;
    const m = re.exec(v);
    if (!m) continue;
    if (Number(m[1]) > 12) aOver = true;
    if (Number(m[2]) > 12) bOver = true;
    if (aOver && bOver) break;
  }
  if (aOver && !bOver) return 'dmy';
  if (bOver && !aOver) return 'mdy';
  return 'dmy';
}

const MONTH_IDX: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function timePart(s: string): number {
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(s);
  if (!m) return 0;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const sec = m[3] ? Number(m[3]) : 0;
  const ap = m[4]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59) return NaN;
  return ((h * 60 + min) * 60 + sec) * 1000;
}

function valid(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2200 || m < 0 || m > 11 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, m, d));
  return t.getUTCMonth() === m && t.getUTCDate() === d;
}

/** Returns epoch milliseconds (UTC components), or NaN when the value is not a valid date. */
export function parseDate(v: Cell, order: DateOrder): number {
  if (v === null || v === undefined || v === '') return NaN;
  if (v instanceof Date) {
    const t = v.getTime();
    return isNaN(t) ? NaN : Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), v.getHours(), v.getMinutes(), v.getSeconds());
  }
  if (typeof v === 'number') {
    if (v >= 1 && v < 100000) return Math.round((v - 25569) * 86400000);
    if (v >= 19000101 && v <= 22001231) {
      const y = Math.floor(v / 10000), m = Math.floor((v % 10000) / 100) - 1, d = v % 100;
      return valid(y, m, d) ? Date.UTC(y, m, d) : NaN;
    }
    if (v > 1e11 && v < 1e14) return v;
    if (v > 1e9 && v <= 1e11) return v * 1000;
    return NaN;
  }
  if (typeof v !== 'string') return NaN;
  const s = v.trim();
  if (!s) return NaN;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})(?:[T\s](.*))?$/.exec(s))) {
    const y = +m[1], mo = +m[2] - 1, d = +m[3];
    if (!valid(y, mo, d)) return NaN;
    const t = m[4] ? timePart(m[4]) : 0;
    return isNaN(t) ? NaN : Date.UTC(y, mo, d) + t;
  }
  if ((m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:[T,\s]+(.*))?$/.exec(s))) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += y < 70 ? 2000 : 1900;
    let d = order === 'dmy' ? a : b;
    let mo = (order === 'dmy' ? b : a) - 1;
    if (!valid(y, mo, d)) {
      // try the other order when this one is impossible
      const d2 = order === 'dmy' ? b : a;
      const mo2 = (order === 'dmy' ? a : b) - 1;
      if (valid(y, mo2, d2)) { d = d2; mo = mo2; } else return NaN;
    }
    const t = m[4] ? timePart(m[4]) : 0;
    return isNaN(t) ? NaN : Date.UTC(y, mo, d) + t;
  }
  if (/^\d{8}$/.test(s)) return parseDate(Number(s), order);
  if ((m = /^(\d{1,2})[\s\-]([A-Za-z]{3,9})[\s\-,]+(\d{2,4})(?:[T,\s]+(.*))?$/.exec(s))) {
    const mo = MONTH_IDX[m[2].slice(0, 3).toLowerCase()];
    let y = +m[3];
    if (y < 100) y += y < 70 ? 2000 : 1900;
    if (mo === undefined || !valid(y, mo, +m[1])) return NaN;
    const t = m[4] ? timePart(m[4]) : 0;
    return isNaN(t) ? NaN : Date.UTC(y, mo, +m[1]) + t;
  }
  if ((m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:[T,\s]+(.*))?$/.exec(s))) {
    const mo = MONTH_IDX[m[1].slice(0, 3).toLowerCase()];
    if (mo === undefined || !valid(+m[3], mo, +m[2])) return NaN;
    const t = m[4] ? timePart(m[4]) : 0;
    return isNaN(t) ? NaN : Date.UTC(+m[3], mo, +m[2]) + t;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const t = Date.parse(s);
    if (!isNaN(t)) return t;
  }
  return NaN;
}

export interface Prepared {
  cust: string[];
  invoice: string[];
  ts: Float64Array;
  amount: Float64Array;
  rowsRead: number;
  counts: { badDate: number; badQuantity: number; badPrice: number; missingCustomer: number; returns: number; nonPositive: number };
}

function custKey(v: Cell): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  let s = String(v).trim();
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
  const l = s.toLowerCase();
  if (!s || l === 'nan' || l === 'null' || l === 'none' || l === 'na' || l === 'n/a' || l === 'undefined') return '';
  return s;
}

export function prepare(rows: Cell[][], mapping: Mapping): Prepared {
  const ci = mapping['CustomerID'], ii = mapping['InvoiceNo'], di = mapping['InvoiceDate'], qi = mapping['Quantity'], pi = mapping['UnitPrice'];
  const sample: Cell[] = [];
  for (let r = 1; r < rows.length && sample.length < 20000; r++) sample.push(rows[r][di]);
  const order = detectDateOrder(sample);

  const cust: string[] = [];
  const invoice: string[] = [];
  const tsArr: number[] = [];
  const amtArr: number[] = [];
  const counts = { badDate: 0, badQuantity: 0, badPrice: 0, missingCustomer: 0, returns: 0, nonPositive: 0 };
  let rowsRead = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every(c => c === null || c === undefined || String(c).trim() === '')) continue;
    rowsRead++;
    const c = custKey(row[ci]);
    const q = parseNumber(row[qi]);
    const p = parseNumber(row[pi]);
    const t = parseDate(row[di], order);
    let bad = false;
    if (isNaN(t)) { counts.badDate++; bad = true; }
    if (isNaN(q)) { counts.badQuantity++; bad = true; }
    if (isNaN(p)) { counts.badPrice++; bad = true; }
    if (!c) { counts.missingCustomer++; bad = true; }
    if (bad) continue;
    const invRaw = ii !== undefined ? row[ii] : null;
    let inv = invRaw === null || invRaw === undefined ? '' : String(invRaw).trim();
    if (/^\d+\.0+$/.test(inv)) inv = inv.replace(/\.0+$/, '');
    if (/^c\d/i.test(inv) || q <= 0) { counts.returns++; continue; }
    if (p <= 0) { counts.nonPositive++; continue; }
    if (!inv) inv = `${c}|${Math.floor(t / 86400000)}`;
    cust.push(c);
    invoice.push(inv);
    tsArr.push(t);
    amtArr.push(q * p);
  }
  return { cust, invoice, ts: Float64Array.from(tsArr), amount: Float64Array.from(amtArr), rowsRead, counts };
}

export function validate(mapping: Mapping, prep: Prepared | null): ValidationReport {
  const issues: ValidationIssue[] = [];
  const missing = REQUIRED_COLUMNS.filter(c => !(c in mapping));
  for (const m of missing) {
    const hints: Record<string, string> = {
      InvoiceNo: 'Add an InvoiceNo column with one invoice or order number per row, such as 536365.',
      InvoiceDate: 'Add an InvoiceDate column with a valid date and time, such as 2010-12-01 08:26.',
      Quantity: 'Add a Quantity column with whole numbers, such as 6.',
      UnitPrice: 'Add a UnitPrice column with a decimal number without a currency symbol, such as 2.55.',
      CustomerID: 'Add a CustomerID column and use a valid ID, such as 17850.',
    };
    issues.push({ title: `Missing required column: ${m}`, hint: hints[m], blocking: true });
  }
  if (!prep || missing.length) {
    return { ok: false, issues, rowsRead: prep?.rowsRead ?? 0, rowsKept: 0, missingColumns: missing };
  }
  const total = Math.max(prep.rowsRead, 1);
  const limit = total * 0.05;
  const add = (n: number, title: string, hint: string) => {
    if (n > 0) issues.push({ title: n > limit ? title : `${title} (${n.toLocaleString('en-US')} rows skipped)`, hint, blocking: n > limit });
  };
  add(prep.counts.badDate, 'Invalid dates in InvoiceDate', 'Use a valid date and time, such as 2010-12-01 08:26.');
  add(prep.counts.badPrice, 'Non-numeric values in UnitPrice', 'Use a decimal number without a currency symbol, such as 2.55.');
  add(prep.counts.badQuantity, 'Non-numeric values in Quantity', 'Use whole numbers, such as 6.');
  if (prep.counts.missingCustomer > limit) {
    issues.push({ title: 'Too many rows without a CustomerID', hint: 'Each sale needs a valid CustomerID, such as 17850.', blocking: true });
  }
  if (prep.cust.length === 0 && !issues.some(i => i.blocking)) {
    issues.push({ title: 'No usable rows after cleaning', hint: 'Rows need a customer ID, a positive quantity and a positive unit price.', blocking: true });
  }
  return { ok: !issues.some(i => i.blocking), issues, rowsRead: prep.rowsRead, rowsKept: prep.cust.length, missingColumns: missing };
}
