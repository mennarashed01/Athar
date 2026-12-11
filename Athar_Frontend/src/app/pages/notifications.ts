import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AppNotification } from '../core/models';
import { WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-notifications',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notifications.html',
  styleUrl: './notifications.css',
})
export class NotificationsPage implements OnInit {
  ws = inject(WorkspaceService);
  private router = inject(Router);
  filter = signal<'all' | 'unread'>('all');
  loading = signal(false);
  error = signal<string | null>(null);

  list = computed(() => {
    const all = this.ws.notifications();
    return this.filter() === 'unread' ? all.filter(n => !n.read) : all;
  });

  groups = computed(() => {
    const l = this.list();
    const today = l.filter(n => n.group === 'today');
    const earlier = l.filter(n => n.group !== 'today');
    return [{ name: 'Today', items: today }, { name: 'Earlier', items: earlier }].filter(g => g.items.length);
  });

  ngOnInit() {
    void this.load();
  }

  async load() {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.ws.loadNotifications('all');
    if (!res.ok) this.error.set(res.error);
    this.loading.set(false);
  }

  when(n: AppNotification) {
    return n.timeLabel;
  }

  async open(n: AppNotification) {
    if (!n.read) await this.ws.markRead(n.id);
    void this.router.navigateByUrl(n.route);
  }

  async markAllRead() {
    const res = await this.ws.markAllRead();
    if (!res.ok) this.error.set(res.error);
  }

  settings() { void this.router.navigate(['/app/settings'], { queryParams: { tab: 'notifications' } }); }
}
