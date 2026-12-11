import { dayToIso, median, monthLong, monthShort, quantile } from './format';
import { Analysis, Histogram, KpiSet, MonthPoint, SEGMENT_ORDER, SegmentName, SegmentStat } from './models';
import { Prepared } from './prepare';

export class AnalysisError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const tick = () => new Promise<void>(r => setTimeout(r, 0));
const DAY = 86400000;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface KResult { labels: Int32Array; centers: Float64Array; inertia: number }

async function kmeans(X: Float64Array, n: number, d: number, k: number, onStep: () => Promise<void>): Promise<KResult> {
  let best: KResult | null = null;
  const inits = n > 60000 ? 3 : 6;
  for (let run = 0; run < inits; run++) {
    const rand = rng(42 + run * 101);
    const centers = new Float64Array(k * d);
    const first = Math.floor(rand() * n);
    for (let j = 0; j < d; j++) centers[j] = X[first * d + j];
    const dist = new Float64Array(n).fill(Infinity);
    for (let c = 1; c < k; c++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let j = 0; j < d; j++) { const diff = X[i * d + j] - centers[(c - 1) * d + j]; s += diff * diff; }
        if (s < dist[i]) dist[i] = s;
        sum += dist[i];
      }
      let target = rand() * sum;
      let pick = n - 1;
      for (let i = 0; i < n; i++) { target -= dist[i]; if (target <= 0) { pick = i; break; } }
      for (let j = 0; j < d; j++) centers[c * d + j] = X[pick * d + j];
    }
    const labels = new Int32Array(n);
    let inertia = 0;
    for (let iter = 0; iter < 100; iter++) {
      let changed = 0;
      inertia = 0;
      for (let i = 0; i < n; i++) {
        let bi = 0, bd = Infinity;
        for (let c = 0; c < k; c++) {
          let s = 0;
          for (let j = 0; j < d; j++) { const diff = X[i * d + j] - centers[c * d + j]; s += diff * diff; }
          if (s < bd) { bd = s; bi = c; }
        }
        if (labels[i] !== bi || iter === 0) changed++;
        labels[i] = bi;
        inertia += bd;
      }
      const sums = new Float64Array(k * d);
      const cnt = new Int32Array(k);
      for (let i = 0; i < n; i++) {
        const c = labels[i];
        cnt[c]++;
        for (let j = 0; j < d; j++) sums[c * d + j] += X[i * d + j];
      }
      for (let c = 0; c < k; c++) {
        if (cnt[c] === 0) {
          const far = Math.floor(rand() * n);
          for (let j = 0; j < d; j++) centers[c * d + j] = X[far * d + j];
        } else {
          for (let j = 0; j < d; j++) centers[c * d + j] = sums[c * d + j] / cnt[c];
        }
      }
      if (changed === 0) break;
      if (iter % 10 === 9) await onStep();
    }
    if (!best || inertia < best.inertia) best = { labels: labels.slice(), centers: centers.slice(), inertia };
    await onStep();
  }
  return best!;
}

function silhouette(P: Float64Array, d: number, labels: Int32Array, k: number): number {
  const m = labels.length;
  if (m < 3) return 0;
  const sizes = new Int32Array(k);
  for (let i = 0; i < m; i++) sizes[labels[i]]++;
  if (sizes.filter(s => s > 0).length < 2) return 0;
  let total = 0;
  for (let i = 0; i < m; i++) {
    const sums = new Float64Array(k);
    for (let j = 0; j < m; j++) {
      if (i === j) continue;
      let s = 0;
      for (let t = 0; t < d; t++) { const df = P[i * d + t] - P[j * d + t]; s += df * df; }
      sums[labels[j]] += Math.sqrt(s);
    }
    const own = labels[i];
    if (sizes[own] <= 1) continue;
    const a = sums[own] / (sizes[own] - 1);
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== own && sizes[c] > 0) b = Math.min(b, sums[c] / sizes[c]);
    total += (b - a) / Math.max(a, b || 1);
  }
  return total / m;
}

function ward(P: Float64Array, d: number, k: number): Int32Array {
  const n = P.length / d;
  const D: Float64Array[] = [];
  for (let i = 0; i < n; i++) {
    D.push(new Float64Array(n));
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let s = 0;
      for (let t = 0; t < d; t++) { const df = P[i * d + t] - P[j * d + t]; s += df * df; }
      D[i][j] = D[j][i] = s;
    }
  }
  const size = new Float64Array(n).fill(1);
  const active = new Uint8Array(n).fill(1);
  const members: number[][] = Array.from({ length: n }, (_, i) => [i]);
  let alive = n;
  while (alive > k) {
    let bi = -1, bj = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (!active[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (active[j] && D[i][j] < bd) { bd = D[i][j]; bi = i; bj = j; }
      }
    }
    for (let c = 0; c < n; c++) {
      if (!active[c] || c === bi || c === bj) continue;
      const nk = size[c], ni = size[bi], nj = size[bj];
      const v = ((ni + nk) * D[bi][c] + (nj + nk) * D[bj][c] - nk * D[bi][bj]) / (ni + nj + nk);
      D[bi][c] = D[c][bi] = v;
    }
    size[bi] += size[bj];
    members[bi].push(...members[bj]);
    active[bj] = 0;
    alive--;
  }
  const labels = new Int32Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) {
    if (!active[i]) continue;
    for (const m of members[i]) labels[m] = c;
    c++;
  }
  return labels;
}

function histogramCapped(values: number[], bins: number, cap: number, formatEnd: string, formatStart: string): Histogram {
  const out = new Array(bins).fill(0);
  const width = cap > 0 ? cap / bins : 1;
  for (const v of values) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor(v / width)));
    out[idx]++;
  }
  return { bins: out, labelStart: formatStart, labelEnd: formatEnd };
}

export interface Timings { read: number; clean: number }

export async function runAnalysis(
  prep: Prepared,
  meta: { fileName: string; fileSize: number; format: string },
  pre: Timings,
  onProgress: (pct: number, step: number) => void,
): Promise<Analysis> {
  const n = prep.cust.length;
  const t0 = performance.now();
  onProgress(22, 1);
  await tick();

  // ---- reporting window ----
  let minDay = Infinity, maxDay = -Infinity;
  const days = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const dd = Math.floor(prep.ts[i] / DAY);
    days[i] = dd;
    if (dd < minDay) minDay = dd;
    if (dd > maxDay) maxDay = dd;
  }
  const end = new Date(maxDay * DAY);
  const y = end.getUTCFullYear(), m = end.getUTCMonth(), dm = end.getUTCDate();
  const startDay = Math.floor(Date.UTC(y - 1, m, dm + 1) / DAY);
  const periodStart = Math.max(startDay, minDay);
  const priorEnd = startDay - 1;
  const priorStart = Math.floor(Date.UTC(y - 2, m, dm + 1) / DAY);
  const hasPrior = minDay <= priorStart + 31 && minDay < startDay;

  const cleanSeconds = pre.clean + (performance.now() - t0) / 1000;
  onProgress(40, 2);
  await tick();

  // ---- per-customer RFM + KPIs ----
  const t1 = performance.now();
  interface Cust { last: number; freq: number; spend: number }
  const customers = new Map<string, Cust>();
  const orderSet = new Set<string>();
  const priorOrders = new Set<string>();
  const priorCust = new Set<string>();
  let revenue = 0, priorRevenue = 0;

  const monthStart = new Date(periodStart * DAY);
  const mBase = monthStart.getUTCFullYear() * 12 + monthStart.getUTCMonth();
  const mEnd = y * 12 + m;
  const mCount = mEnd - mBase + 1;
  const mRev = new Float64Array(mCount);
  const mOrders: Set<string>[] = Array.from({ length: mCount }, () => new Set());
  const mCust: Set<string>[] = Array.from({ length: mCount }, () => new Set());

  for (let i = 0; i < n; i++) {
    const day = days[i];
    const c = prep.cust[i];
    const key = prep.invoice[i];
    if (day >= periodStart) {
      const ok = c + '\u0001' + key;
      let cu = customers.get(c);
      if (!cu) { cu = { last: day, freq: 0, spend: 0 }; customers.set(c, cu); }
      if (day > cu.last) cu.last = day;
      if (!orderSet.has(ok)) { orderSet.add(ok); cu.freq++; }
      cu.spend += prep.amount[i];
      revenue += prep.amount[i];
      const dt = new Date(day * DAY);
      const mi = dt.getUTCFullYear() * 12 + dt.getUTCMonth() - mBase;
      if (mi >= 0 && mi < mCount) { mRev[mi] += prep.amount[i]; mOrders[mi].add(ok); mCust[mi].add(c); }
    } else if (hasPrior && day >= priorStart && day <= priorEnd) {
      priorRevenue += prep.amount[i];
      priorOrders.add(c + '\u0001' + key);
      priorCust.add(c);
    }
  }
  const custCount = customers.size;
  if (custCount < 4) {
    throw new AnalysisError('KMEANS_INSUFFICIENT_SAMPLES', `Only ${custCount} eligible customer${custCount === 1 ? '' : 's'} after cleaning; k=4 requires at least 4.`);
  }

  const ids: string[] = [];
  const R: number[] = [], F: number[] = [], M: number[] = [];
  for (const [id, cu] of customers) {
    ids.push(id);
    R.push(maxDay - cu.last);
    F.push(cu.freq);
    M.push(cu.spend);
  }
  const distinct = new Set<string>();
  for (let i = 0; i < R.length && distinct.size < 4; i++) distinct.add(`${R[i]}|${F[i]}|${M[i].toFixed(2)}`);
  if (distinct.size < 4) {
    throw new AnalysisError('KMEANS_INSUFFICIENT_SAMPLES', `Only ${distinct.size} distinct customer profile${distinct.size === 1 ? '' : 's'} after cleaning; k=4 requires at least 4.`);
  }

  const scoreSeconds = (performance.now() - t1) / 1000;
  onProgress(55, 3);
  await tick();

  // ---- clustering ----
  const t2 = performance.now();
  const d = 3;
  const X = new Float64Array(custCount * d);
  for (let i = 0; i < custCount; i++) {
    X[i * d] = Math.log1p(R[i]);
    X[i * d + 1] = Math.log1p(F[i]);
    X[i * d + 2] = Math.log1p(Math.max(M[i], 0));
  }
  const mean = [0, 0, 0], sd = [0, 0, 0];
  for (let j = 0; j < d; j++) {
    let s = 0;
    for (let i = 0; i < custCount; i++) s += X[i * d + j];
    mean[j] = s / custCount;
    let v = 0;
    for (let i = 0; i < custCount; i++) v += (X[i * d + j] - mean[j]) ** 2;
    sd[j] = Math.sqrt(v / custCount) || 1;
    for (let i = 0; i < custCount; i++) X[i * d + j] = (X[i * d + j] - mean[j]) / sd[j];
  }
  let steps = 0;
  const km = await kmeans(X, custCount, d, 4, async () => {
    steps++;
    onProgress(Math.min(90, 55 + steps * 3), 3);
    await tick();
  });
  onProgress(92, 3);
  await tick();

  // model comparison on a sample
  const sampleN = Math.min(custCount, 300);
  const stride = custCount / sampleN;
  const sample = new Float64Array(sampleN * d);
  const sampleKm = new Int32Array(sampleN);
  for (let s = 0; s < sampleN; s++) {
    const idx = Math.min(custCount - 1, Math.floor(s * stride));
    for (let j = 0; j < d; j++) sample[s * d + j] = X[idx * d + j];
    sampleKm[s] = km.labels[idx];
  }
  const kmSil = silhouette(sample, d, sampleKm, 4);
  const aggLabels = ward(sample, d, 4);
  const aggSil = silhouette(sample, d, aggLabels, 4);
  const clusterSeconds = (performance.now() - t2) / 1000;
  onProgress(95, 4);
  await tick();

  // ---- naming ----
  const t3 = performance.now();
  const cnt = [0, 0, 0, 0], sR = [0, 0, 0, 0], sF = [0, 0, 0, 0], sM = [0, 0, 0, 0];
  for (let i = 0; i < custCount; i++) {
    const c = km.labels[i];
    cnt[c]++; sR[c] += R[i]; sF[c] += F[i]; sM[c] += M[i];
  }
  const live = [0, 1, 2, 3].filter(c => cnt[c] > 0);
  if (live.length < 4) {
    throw new AnalysisError('KMEANS_EMPTY_CLUSTER', `The model produced ${live.length} segments from ${custCount} customers; k=4 requires four.`);
  }
  const avg = (c: number) => ({ r: sR[c] / cnt[c], f: sF[c] / cnt[c], m: sM[c] / cnt[c] });
  const z = (c: number) => km.centers[c * d + 1] + km.centers[c * d + 2] - km.centers[c * d];
  const champion = live.reduce((a, b) => (z(b) > z(a) ? b : a));
  const rest1 = live.filter(c => c !== champion);
  const lost = rest1.reduce((a, b) => (avg(b).r > avg(a).r ? b : a));
  const rest2 = rest1.filter(c => c !== lost);
  const loyal = rest2.reduce((a, b) => (avg(b).m > avg(a).m ? b : a));
  const atRisk = rest2.find(c => c !== loyal)!;
  const nameToCluster: Record<SegmentName, number> = { Champions: champion, Loyal: loyal, 'At Risk': atRisk, Lost: lost };

  const segments: SegmentStat[] = SEGMENT_ORDER.map(name => {
    const c = nameToCluster[name];
    const a = avg(c);
    return {
      name,
      customers: cnt[c],
      customerShare: (cnt[c] / custCount) * 100,
      revenue: sM[c],
      revenueShare: revenue > 0 ? (sM[c] / revenue) * 100 : 0,
      avgRecency: a.r,
      avgFrequency: a.f,
      avgMonetary: a.m,
    };
  });

  // ---- distributions ----
  const sortedR = [...R].sort((a, b) => a - b);
  const sortedF = [...F].sort((a, b) => a - b);
  const sortedM = [...M].sort((a, b) => a - b);
  const capR = Math.max(1, quantile(sortedR, 0.97));
  const capM = Math.max(1, quantile(sortedM, 0.95));
  const capF = Math.max(1, quantile(sortedF, 0.95));
  const recHist = histogramCapped(R, 10, capR, 'long ago', 'recent');
  const monHist = histogramCapped(M, 10, capM, 'high', 'low');
  const freqBins = new Array(10).fill(0);
  for (const f of F) freqBins[Math.min(9, Math.max(0, Math.round(f) - 1))]++;
  const freqHist: Histogram = { bins: freqBins, labelStart: '1 order', labelEnd: '10+' };
  const medR = median(sortedR), medF = median(sortedF), medM = median(sortedM);
  const spanDays = Math.max(1, maxDay - periodStart + 1);

  // ---- months ----
  const months: MonthPoint[] = [];
  for (let i = 0; i < mCount; i++) {
    const idx = mBase + i;
    const yy = Math.floor(idx / 12), mm = idx % 12;
    const o = mOrders[i].size;
    months.push({
      key: `${yy}-${String(mm + 1).padStart(2, '0')}`,
      label: monthShort(mm),
      longLabel: monthLong(mm),
      revenue: mRev[i],
      customers: mCust[i].size,
      orders: o,
      aov: o ? mRev[i] / o : 0,
    });
  }

  const orders = orderSet.size;
  const prior: KpiSet | null = hasPrior && priorOrders.size
    ? { revenue: priorRevenue, customers: priorCust.size, orders: priorOrders.size, aov: priorRevenue / priorOrders.size }
    : null;
  const nameSeconds = (performance.now() - t3) / 1000;

  const result: Analysis = {
    fileName: meta.fileName,
    fileSize: meta.fileSize,
    format: meta.format,
    rowsRead: prep.rowsRead,
    rowsKept: n,
    customers: custCount,
    orders,
    revenue,
    aov: orders ? revenue / orders : 0,
    periodStart: dayToIso(periodStart),
    periodEnd: dayToIso(maxDay),
    priorStart: prior ? dayToIso(Math.max(priorStart, minDay)) : null,
    priorEnd: prior ? dayToIso(priorEnd) : null,
    prior,
    analysedAt: new Date().toISOString(),
    refDate: dayToIso(maxDay),
    months,
    segments,
    rfm: {
      recencyMedian: medR,
      frequencyMedian: medF,
      monetaryMedian: medM,
      recencyFill: Math.max(0.04, Math.min(1, 1 - medR / spanDays)),
      frequencyFill: Math.max(0.04, Math.min(1, medF / capF)),
      monetaryFill: Math.max(0.04, Math.min(1, medM / capM)),
      recency: recHist,
      frequency: freqHist,
      monetary: monHist,
      recencyMean: R.reduce((a, b) => a + b, 0) / custCount,
      frequencyMean: F.reduce((a, b) => a + b, 0) / custCount,
      monetaryMean: M.reduce((a, b) => a + b, 0) / custCount,
    },
    model: { k: 4, kmeansSilhouette: kmSil, aggloSilhouette: aggSil, sampleSize: sampleN },
    timings: { read: pre.read, clean: cleanSeconds, score: scoreSeconds, cluster: clusterSeconds, name: nameSeconds },
  };
  onProgress(100, 5);
  return result;
}
