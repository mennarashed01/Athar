import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AppNotification } from '../core/models';
import { fmtClock } from '../core/format';
import { WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-notifications',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.html',
  styleUrl: './notifications.css',
})
export class NotificationsPage {
  ws = inject(WorkspaceService);
  private router = inject(Router);
  filter = signal<'all' | 'unread'>('all');

  list = computed(() => {
    const all = [...this.ws.notifications()].sort((a, b) => b.time.localeCompare(a.time));
    return this.filter() === 'unread' ? all.filter(n => !n.read) : all;
  });

  private isToday(iso: string) {
    const tz = this.ws.prefs().timeZone;
    const f = (d: Date) => { try { return d.toLocaleDateString('en-CA', { timeZone: tz }); } catch { return d.toLocaleDateString('en-CA'); } };
    return f(new Date(iso)) === f(new Date());
  }

  groups = computed(() => {
    const l = this.list();
    const today = l.filter(n => this.isToday(n.time));
    const earlier = l.filter(n => !this.isToday(n.time));
    return [{ name: 'Today', items: today }, { name: 'Earlier', items: earlier }].filter(g => g.items.length);
  });

  when(n: AppNotification) {
    if (this.isToday(n.time)) return fmtClock(n.time, this.ws.prefs().timeZone);
    const days = Math.floor((Date.now() - new Date(n.time).getTime()) / 86400000);
    return days <= 1 ? 'Yesterday' : this.ws.day(n.time.slice(0, 10));
  }

  open(n: AppNotification) {
    this.ws.markRead(n.id);
    void this.router.navigateByUrl(n.route);
  }

  settings() { void this.router.navigate(['/app/settings'], { queryParams: { tab: 'notifications' } }); }
}
