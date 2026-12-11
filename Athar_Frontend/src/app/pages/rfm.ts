import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DataService } from '../core/data.service';
import { fmtDec, fmtInt, fmtMoney } from '../core/format';
import { Histogram } from '../core/models';
import { WorkspaceService } from '../core/workspace.service';

type Metric = 'recency' | 'frequency' | 'monetary';

@Component({
  selector: 'app-rfm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rfm.html',
  styleUrl: './rfm.css',
})
export class RfmPage {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  selected = signal<Metric>('recency');
  a = this.data.analysis;

  cards = computed(() => {
    const a = this.a()!;
    const r = a.rfm;
    return [
      { key: 'recency' as Metric, title: 'Recency', value: `${fmtInt(r.recencyMedian)} days`, caption: 'median days since last order', hist: r.recency },
      { key: 'frequency' as Metric, title: 'Frequency', value: `${fmtDec(r.frequencyMedian)} orders`, caption: 'median orders per customer', hist: r.frequency },
      { key: 'monetary' as Metric, title: 'Monetary', value: fmtMoney(r.monetaryMedian), caption: 'median spend per customer', hist: r.monetary },
    ];
  });

  bars(h: Histogram) {
    const max = Math.max(1, ...h.bins);
    const total = h.bins.reduce((x, y) => x + y, 0) || 1;
    let acc = 0;
    let medianBin = h.bins.length - 1;
    for (let i = 0; i < h.bins.length; i++) {
      acc += h.bins[i];
      if (acc >= total / 2) { medianBin = i; break; }
    }
    return h.bins.map((v, i) => ({ height: Math.max(6, (v / max) * 100), dark: i <= medianBin }));
  }

  chip = computed(() => `Median time since the last order: ${fmtInt(this.a()!.rfm.recencyMedian)} days. Use it to time win-back offers.`);

  points = computed(() => {
    const a = this.a()!;
    const lost = a.segments.find(s => s.name === 'Lost')!;
    return [
      { bold: false, text: 'Retain Champions with early access. They order often and spend the most.' },
      { bold: true, text: `Test a win-back offer for Lost customers. They last ordered ${fmtInt(lost.avgRecency)} days ago on average.` },
      { bold: false, text: 'Use loyalty points and relevant bundles to encourage repeat orders from Loyal customers.' },
    ];
  });
}
