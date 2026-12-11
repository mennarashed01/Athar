import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { fmtMoney } from '../core/format';
import { DonutComponent, SparklineComponent } from '../ui/charts';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-landing',
  imports: [RouterLink, IconComponent, DonutComponent, SparklineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './landing.html',
  styleUrl: './landing.css',
})
export class LandingPage implements OnInit {
  auth = inject(AuthService);
  private data = inject(DataService);

  roles = [
    { icon: 'chart', title: 'Data analyst', sub: 'Prepares and checks the data', points: ['Upload the sales file once', 'See RFM scores and cluster quality'], chip: 'Hours of analysis in minutes' },
    { icon: 'dollar', title: 'Business owner', sub: 'Decides where to invest', points: ['Revenue by segment at a glance', 'Identify your Champions'], chip: 'Clear decisions backed by data' },
    { icon: 'mail', title: 'Marketing team', sub: 'Runs the campaigns', points: ['A ready action for every segment', 'Win-back, loyalty and VIP offers'], chip: 'The right offer to the right customer' },
    { icon: 'users', title: 'The whole company', sub: 'Works from one source of truth', points: ['One shared view of every customer', 'Same segments across all teams'], chip: 'Everyone aligned on the customer' },
  ];

  gets = [
    { icon: 'pie', title: 'Customer segments', text: 'Four segments: Champions, Loyal, At Risk and Lost.' },
    { icon: 'bulb', title: 'Plain-language insights', text: 'Short findings your whole team can read, not just charts.' },
    { icon: 'star', title: 'Recommended actions', text: 'A concrete next step and the reason behind it for each segment.' },
  ];

  private colors = ['#1f8fd6', '#44c4a1', '#f2a63b', '#e5486b'];
  legend = ['Champions', 'Loyal', 'At Risk', 'Lost'];
  live = computed(() => !!this.auth.loggedIn() && !!this.data.analysis());
  slices = computed(() => {
    const a = this.data.analysis();
    const vals = this.live() && a ? a.segments.map(s => s.customers) : [16, 27, 21, 36];
    return vals.map((value, i) => ({ value, color: this.colors[i] }));
  });
  colorOf = (i: number) => this.colors[i];
  revenueText = computed(() => {
    const a = this.data.analysis();
    return this.live() && a ? fmtMoney(a.revenue, a.currency) : 'EGP 24,000,000';
  });
  trend = computed(() => {
    const a = this.data.analysis();
    return this.live() && a && a.months.length > 1 ? a.months.map(m => m.revenue) : [4, 4.6, 4.3, 5.2, 5.6, 5.3, 6.4, 6.8, 7.6, 8.2, 9];
  });
  tag = computed(() => (this.live() ? 'Your data' : 'Sample'));
  insight = computed(() => {
    const a = this.data.analysis();
    if (this.live() && a) {
      return a.keyInsights[0] ?? `${a.segments[0].name} are ${a.segments[0].customerShareLabel}% of customers and ${a.segments[0].revenueShareLabel}% of revenue.`;
    }
    return "Compare each segment's customer share with its share of revenue.";
  });

  ngOnInit() {
    if (this.auth.hasToken()) {
      void this.auth.ensureInitialized().then(ok => {
        if (ok && !this.data.overview()) {
          void this.data.loadOverview();
        }
      });
    }
  }

  go(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  top() { window.scrollTo({ top: 0, behavior: 'smooth' }); }
}
