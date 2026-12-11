import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtMonthYear } from '../core/format';
import { WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

interface NavItem { label: string; route: string; icon: string; needsData: boolean; extra?: string }

@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterOutlet, FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class ShellComponent implements OnInit {
  auth = inject(AuthService);
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private router = inject(Router);
  private dialogs = inject(DialogsService);

  nav: NavItem[] = [
    { label: 'Business overview', route: '/app/overview', icon: 'grid', needsData: false },
    { label: 'Customer analysis', route: '/app/analysis', icon: 'users', needsData: true, extra: '/app/search' },
    { label: 'Segment profiles', route: '/app/segments', icon: 'pie', needsData: true },
    { label: 'Recommendations', route: '/app/recommendations', icon: 'star', needsData: true },
    { label: 'Data upload', route: '/app/upload', icon: 'upload', needsData: false },
    { label: 'Settings', route: '/app/settings', icon: 'sun', needsData: false },
  ];

  url = toSignal(
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(() => this.router.url)),
    { initialValue: this.router.url },
  );

  query = '';

  period = computed(() => {
    const label = this.ws.periodLabel();
    if (label) return label;
    const a = this.data.analysis();
    return a ? `${fmtMonthYear(a.periodStart)}–${fmtMonthYear(a.periodEnd)}` : 'No reporting period yet';
  });

  placeholder = computed(() => {
    if (!this.data.hasAnalysis()) return 'Segment search unavailable until analysis';
    return this.url().startsWith('/app/search') ? 'Browsing segments' : 'Browse segments';
  });

  ngOnInit() {
    void this.initShell();
  }

  private async initShell() {
    await this.ws.ensureLoaded();
    if (this.ws.analysisBanner() && this.data.stage() !== 'processing') {
      await this.data.syncRunningStatus();
    }
  }

  isActive(n: NavItem) {
    const u = this.url().split('?')[0];
    return u === n.route || u.startsWith(n.route + '/') || (!!n.extra && u.startsWith(n.extra));
  }

  search(ev: Event) {
    ev.preventDefault();
    if (!this.data.hasAnalysis()) return;
    const q = this.query.trim();
    void this.router.navigate(['/app/search'], { queryParams: q ? { q } : {} });
  }

  async openPeriod() {
    if (!this.data.hasAnalysis()) return;
    if (!this.data.overview()) {
      await this.data.loadOverview();
    }
    this.dialogs.reportingPeriod();
  }
}
