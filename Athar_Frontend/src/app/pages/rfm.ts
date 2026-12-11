import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DataService } from '../core/data.service';
import { fmtDec, fmtInt, fmtMoney } from '../core/format';
import { Histogram } from '../core/models';
import { WorkspaceService } from '../core/workspace.service';

type Metric = 'recency' | 'frequency' | 'monetary';

function toHistogram(bins: { label: string; customers: number }[] | undefined): Histogram {
  if (!bins?.length) return { bins: [], labels: [], labelStart: '', labelEnd: '' };
  return {
    bins: bins.map(b => b.customers),
    labels: bins.map(b => b.label),
    labelStart: bins[0].label,
    labelEnd: bins[bins.length - 1].label,
  };
}

@Component({
  selector: 'app-rfm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rfm.html',
  styleUrl: './rfm.css',
})
export class RfmPage implements OnInit {
  data = inject(DataService);
  ws = inject(WorkspaceService);
  selected = signal<Metric>('recency');
  ca = this.data.customerAnalysis;

  ngOnInit() {
    void this.data.loadCustomerAnalysis();
  }

  cards = computed(() => {
    const res = this.ca();
    if (!res?.has_data || !res.rfm || !res.distributions) return [];
    const r = res.rfm;
    const cur = res.currency ?? 'EGP';
    return [
      { key: 'recency' as Metric, title: 'Recency', value: `${fmtInt(r.recency_days)} days`, caption: 'median days since last order', hist: toHistogram(res.distributions.recency) },
      { key: 'frequency' as Metric, title: 'Frequency', value: `${fmtDec(r.frequency_orders)} orders`, caption: 'median orders per customer', hist: toHistogram(res.distributions.frequency) },
      { key: 'monetary' as Metric, title: 'Monetary', value: fmtMoney(r.monetary, cur), caption: 'median spend per customer', hist: toHistogram(res.distributions.monetary) },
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

  chip = computed(() => this.ca()?.recency_note ?? '');

  points = computed(() => {
    const list = this.ca()?.what_this_means ?? [];
    return list.map((text, i) => ({ bold: i === 1 || text.includes('Lost customers'), text }));
  });
}
