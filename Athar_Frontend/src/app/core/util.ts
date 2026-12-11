export function downloadText(name: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sampleCsv(): string {
  const rows = ['InvoiceNo,InvoiceDate,StockCode,Description,Quantity,UnitPrice,CustomerID,Country'];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const items = [['85123A', 'Cream hanging heart holder', 2.95], ['71053', 'White metal lantern', 3.39], ['84406B', 'Cream cupid hearts coat hanger', 2.75], ['22752', 'Set 7 babushka nesting boxes', 7.65], ['21730', 'Glass star frosted t-light holder', 4.25]];
  let inv = 536000;
  for (let c = 0; c < 400; c++) {
    const id = 12000 + c;
    const profile = rnd();
    const orders = profile < 0.15 ? 8 + Math.floor(rnd() * 8) : profile < 0.45 ? 4 + Math.floor(rnd() * 4) : 1 + Math.floor(rnd() * 3);
    const spread = profile < 0.15 ? 330 : profile < 0.7 ? 300 : 360;
    const bias = profile < 0.15 ? 0.35 : 1;
    for (let o = 0; o < orders; o++) {
      inv++;
      const dayOffset = Math.floor(Math.pow(rnd(), bias * 2.2) * spread);
      const d = new Date(Date.UTC(2025, 10, 30) - dayOffset * 86400000);
      const date = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(8 + Math.floor(rnd() * 9)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}`;
      const lines = 1 + Math.floor(rnd() * 3);
      for (let l = 0; l < lines; l++) {
        const it = items[Math.floor(rnd() * items.length)];
        const qty = 1 + Math.floor(rnd() * (profile < 0.15 ? 24 : 8));
        rows.push(`${inv},${date},${it[0]},"${it[1]}",${qty},${it[2]},${id},Egypt`);
      }
    }
  }
  return rows.join('\n');
}

export function csvEscape(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
