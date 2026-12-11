import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt, fmtMoney, fmtSigned } from '../core/format';
import { WorkspaceService } from '../core/workspace.service';
import { AreaChartComponent, DonutComponent } from '../ui/charts';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-overview',
  imports: [RouterLink, IconComponent, DonutComponent, AreaChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './overview.html',
  styleUrl: './overview.css',
})
export class OverviewPage implements OnInit {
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

  ngOnInit() {
    void this.data.loadOverview();
  }

  chips = computed(() => {
    const a = this.a();
    if (!a) return [];
    const out = [`${this.ws.day(a.periodStart)} - ${this.ws.day(a.periodEnd)}`];
    if (a.priorStart && a.priorEnd) out.push(`vs ${this.ws.day(a.priorStart)} - ${this.ws.day(a.priorEnd)}`);
    out.push(a.fileName, `Last analysed ${this.ws.stamp(a.analysedAt).split(' at ')[0]}`);
    return out;
  });

  championLine = computed(() => this.a()?.headline ?? '');

  kpis = computed(() => {
    const a = this.a();
    if (!a) return null;
    const badge = (v: number | null) => ({ text: fmtSigned(v), tone: v === null ? 'na' : v >= 0 ? 'up' : 'down' });
    return {
      revenue: badge(a.kpis.revenue.changePct),
      customers: badge(a.kpis.customers.changePct),
      orders: badge(a.kpis.orders.changePct),
      aov: badge(a.kpis.aov.changePct),
    };
  });

  unit = computed(() => {
    const a = this.a();
    const max = Math.max(0, ...(a?.months.map(m => m.revenue) ?? [0]));
    if (max >= 1e6) return { value: 1e6, label: `${a?.currency ?? 'EGP'} millions` };
    if (max >= 1e3) return { value: 1e3, label: `${a?.currency ?? 'EGP'} thousands` };
    return { value: 1, label: a?.currency ?? 'EGP' };
  });

  slices = computed(() => (this.a()?.segments ?? []).map(s => ({ value: s.customers, color: SEGMENT_INFO[s.name].color })));
  monthlyRevenue = computed(() => this.a()?.months.map(m => m.revenue) ?? []);
  monthLabels = computed(() => this.a()?.months.map(m => m.label) ?? []);
  insights = computed(() => this.a()?.keyInsights ?? []);
  actions = computed(() => this.a()?.recommendedActions ?? []);
  banner = computed(() => this.ws.analysisBanner());

  openKpi() { void this.dialogs.kpiInfo(); }
  openRec() { void this.router.navigateByUrl('/app/recommendations'); }
}
