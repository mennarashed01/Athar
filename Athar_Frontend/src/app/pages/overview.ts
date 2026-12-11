import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt, fmtMoney, fmtSigned, pctChange } from '../core/format';
import { SegmentName } from '../core/models';
import { WorkspaceService } from '../core/workspace.service';
import { AreaChartComponent, DonutComponent, SparklineComponent } from '../ui/charts';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-overview',
  imports: [RouterLink, IconComponent, DonutComponent, SparklineComponent, AreaChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './overview.html',
  styleUrl: './overview.css',
})
export class OverviewPage {
  auth = inject(AuthService);
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private dialogs = inject(DialogsService);
  private router = inject(Router);

  info = SEGMENT_INFO;
  fmtInt = fmtInt;
  fmtDec = fmtDec;
  fmtMoney = fmtMoney;

  a = this.data.analysis;

  chips = computed(() => {
    const a = this.a();
    if (!a) return [];
    const out = [`${this.ws.day(a.periodStart)} - ${this.ws.day(a.periodEnd)}`];
    if (a.priorStart && a.priorEnd) out.push(`vs ${this.ws.day(a.priorStart)} - ${this.ws.day(a.priorEnd)}`);
    out.push(a.fileName, `Last analysed ${this.ws.stamp(a.analysedAt).split(' at ')[0]}`);
    return out;
  });

  championLine = computed(() => {
    const c = this.a()?.segments[0];
    return c ? `${c.name} account for ${Math.round(c.revenueShare)}% of revenue.` : '';
  });

  kpis = computed(() => {
    const a = this.a();
    if (!a) return null;
    const p = a.prior;
    const badge = (v: number | null) => ({ text: fmtSigned(v), tone: v === null ? 'na' : v >= 0 ? 'up' : 'down' });
    return {
      revenue: badge(pctChange(a.revenue, p?.revenue)),
      customers: badge(pctChange(a.customers, p?.customers)),
      orders: badge(pctChange(a.orders, p?.orders)),
      aov: badge(pctChange(a.aov, p?.aov)),
    };
  });

  unit = computed(() => {
    const a = this.a();
    const max = Math.max(0, ...(a?.months.map(m => m.revenue) ?? [0]));
    if (max >= 1e6) return { value: 1e6, label: 'EGP millions' };
    if (max >= 1e3) return { value: 1e3, label: 'EGP thousands' };
    return { value: 1, label: 'EGP' };
  });

  slices = computed(() => (this.a()?.segments ?? []).map(s => ({ value: s.customers, color: SEGMENT_INFO[s.name].color })));
  monthlyRevenue = computed(() => this.a()?.months.map(m => m.revenue) ?? []);
  monthLabels = computed(() => this.a()?.months.map(m => m.label) ?? []);
  customersSeries = computed(() => this.a()?.months.map(m => m.customers) ?? []);
  ordersSeries = computed(() => this.a()?.months.map(m => m.orders) ?? []);
  aovSeries = computed(() => this.a()?.months.map(m => m.aov) ?? []);

  insights = computed(() => {
    const a = this.a();
    if (!a) return [];
    const c = a.segments[0];
    const top = a.months.reduce((x, y) => (y.revenue > x.revenue ? y : x), a.months[0]);
    return [
      `${c.name} make up ${Math.round(c.customerShare)}% of customers but generate ${Math.round(c.revenueShare)}% of revenue.`,
      a.months.length > 1 ? `Monthly revenue was highest in ${top.longLabel}.` : `All revenue falls in ${top.longLabel}.`,
      'Test a win-back offer for Lost customers.',
    ];
  });

  actions: SegmentName[] = ['Champions', 'Lost', 'Loyal'];

  openKpi() { this.dialogs.kpiInfo(this.unit().label + ' per month'); }
  openRec() { void this.router.navigateByUrl('/app/recommendations'); }
}
