import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { apiUrl, parseApiError } from './api.config';
import {
  AppContextResponse,
  BackendDateFormat,
  BackendDefaultPage,
  BackendTheme,
  FeedbackResponse,
  HelpResponse,
  NotificationItemDto,
  NotificationsResponse,
  PlanReviewedResponse,
  PreferencesExportPreviewResponse,
  RecommendationItemDto,
  RecommendationPlanResponse,
  RecommendationsResponse,
  SecurityResponse,
  SegmentsExportPreviewResponse,
  SettingsResponse,
  SignOutOthersResponse,
} from './api.types';
import { AuthService } from './auth.service';
import { DateFmt, fmtDay, fmtTimestamp } from './format';
import { AppNotification, Prefs, RecStatus } from './models';

export const TIME_ZONES = [
  'Africa/Cairo', 'UTC', 'Europe/London', 'Europe/Paris', 'Europe/Istanbul', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Tokyo', 'Australia/Sydney', 'America/New_York', 'America/Chicago', 'America/Los_Angeles',
];

export const DEFAULT_PAGES: { label: string; route: string; apiValue: BackendDefaultPage }[] = [
  { label: 'Business overview', route: '/app/overview', apiValue: 'business-overview' },
  { label: 'Customer analysis', route: '/app/analysis', apiValue: 'customer-analysis' },
  { label: 'Segment profiles', route: '/app/segments', apiValue: 'segment-profiles' },
  { label: 'Recommendations', route: '/app/recommendations', apiValue: 'recommendations' },
];

const DATE_FMT_FROM_API: Record<BackendDateFormat, Prefs['dateFormat']> = {
  'DD/MM/YYYY': 'DD / MM / YYYY',
  'MM/DD/YYYY': 'MM / DD / YYYY',
  'YYYY-MM-DD': 'YYYY / MM / DD',
};

const DATE_FMT_TO_API: Record<Prefs['dateFormat'], BackendDateFormat> = {
  'DD / MM / YYYY': 'DD/MM/YYYY',
  'MM / DD / YYYY': 'MM/DD/YYYY',
  'YYYY / MM / DD': 'YYYY-MM-DD',
};

const THEME_FROM_API: Record<BackendTheme, Prefs['theme']> = {
  light: 'Light',
  dark: 'Dark',
  auto: 'Auto',
};

const THEME_TO_API: Record<Prefs['theme'], BackendTheme> = {
  Light: 'light',
  Dark: 'dark',
  Auto: 'auto',
};

export function mapNotificationRoute(link: string): string {
  switch (link) {
    case '/business-overview': return '/app/overview';
    case '/customer-analysis': return '/app/analysis';
    case '/segment-profiles': return '/app/segments';
    case '/recommendations': return '/app/recommendations';
    default: return link.startsWith('/app/') ? link : '/app/overview';
  }
}

export function defaultPrefs(): Prefs {
  return {
    language: 'English',
    timeZone: 'Africa/Cairo',
    dateFormat: 'DD / MM / YYYY',
    defaultPage: 'Business overview',
    theme: 'Light',
    showTips: true,
    notif: {
      analysis: { app: true, email: true },
      recommendations: { app: true, email: false },
      team: { app: true, email: false },
      news: { app: false, email: false },
    },
  };
}

function mapSettingsToPrefs(s: SettingsResponse): Prefs {
  const byKey = new Map(s.notifications.map(n => [n.key, n]));
  const page = DEFAULT_PAGES.find(p => p.apiValue === s.appearance.default_page)?.label ?? 'Business overview';
  return {
    language: 'English',
    timeZone: s.appearance.time_zone || 'Africa/Cairo',
    dateFormat: DATE_FMT_FROM_API[s.appearance.date_format] ?? 'DD / MM / YYYY',
    defaultPage: page,
    theme: THEME_FROM_API[s.appearance.theme] ?? 'Light',
    showTips: s.appearance.show_tips,
    notif: {
      analysis: {
        app: byKey.get('analysis_results')?.in_app ?? true,
        email: byKey.get('analysis_results')?.email ?? true,
      },
      recommendations: {
        app: byKey.get('personalized_recommendations')?.in_app ?? true,
        email: byKey.get('personalized_recommendations')?.email ?? false,
      },
      team: {
        app: byKey.get('team_activity')?.in_app ?? true,
        email: byKey.get('team_activity')?.email ?? false,
      },
      news: {
        app: byKey.get('product_news')?.in_app ?? false,
        email: byKey.get('product_news')?.email ?? false,
      },
    },
  };
}

function mapNotificationItem(n: NotificationItemDto): AppNotification {
  return {
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    time: n.created_at,
    timeLabel: n.time_label,
    group: n.group,
    read: n.is_read,
    linkLabel: n.cta_label,
    route: mapNotificationRoute(n.link),
  };
}

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  readonly context = signal<AppContextResponse | null>(null);
  readonly prefs = signal<Prefs>(defaultPrefs());
  readonly notifications = signal<AppNotification[]>([]);
  readonly notificationsLoaded = signal(false);
  readonly unreadCount = signal(0);
  readonly recommendations = signal<RecommendationItemDto[]>([]);
  readonly recommendationsNote = signal('');
  readonly recommendationsLoaded = signal(false);

  readonly hasData = computed(() => this.context()?.has_data ?? false);
  readonly periodLabel = computed(() => this.context()?.period_label ?? null);
  readonly searchAvailable = computed(() => this.context()?.search_available ?? false);
  readonly analysisBanner = computed(() => this.context()?.analysis_banner ?? null);
  readonly isSampleWorkspace = computed(() => this.context()?.is_sample_workspace ?? false);
  readonly unread = computed(() => (this.notificationsLoaded() ? this.notifications().filter(n => !n.read).length : this.unreadCount()));
  readonly timeZones = computed(() => {
    const tz = this.prefs().timeZone;
    return TIME_ZONES.includes(tz) ? TIME_ZONES : [tz, ...TIME_ZONES];
  });

  private mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  private loadedForUserId: number | null = null;
  private loadPromise: Promise<void> | null = null;

  constructor() {
    let first = true;
    effect(() => {
      const id = this.auth.user()?.id ?? null;
      untracked(() => {
        if (first) {
          first = false;
          if (id) void this.ensureLoaded();
          return;
        }
        if (!id) {
          this.resetState();
        } else if (id !== this.loadedForUserId) {
          void this.reloadNow();
        }
      });
    });
    effect(() => {
      const t = this.prefs().theme;
      this.applyTheme(t);
    });
    this.mq?.addEventListener?.('change', () => this.applyTheme(this.prefs().theme));
  }

  private resetState() {
    this.loadedForUserId = null;
    this.context.set(null);
    this.prefs.set(defaultPrefs());
    this.notifications.set([]);
    this.notificationsLoaded.set(false);
    this.unreadCount.set(0);
    this.recommendations.set([]);
    this.recommendationsNote.set('');
    this.recommendationsLoaded.set(false);
  }

  async ensureLoaded(): Promise<void> {
    const id = this.auth.user()?.id ?? null;
    if (!id) return;
    if (this.loadedForUserId === id && this.context()) return;
    if (!this.loadPromise) {
      this.loadPromise = this.reloadNow().finally(() => {
        this.loadPromise = null;
      });
    }
    return this.loadPromise;
  }

  async reloadNow(): Promise<void> {
    const id = this.auth.user()?.id ?? null;
    if (!id) {
      this.resetState();
      return;
    }
    this.loadedForUserId = id;
    await Promise.all([this.refreshContext(), this.loadSettings()]);
  }

  async refreshContext(): Promise<AppContextResponse | null> {
    if (!this.auth.getToken()) return null;
    try {
      const ctx = await firstValueFrom(this.http.get<AppContextResponse>(apiUrl('/api/app/context')));
      this.context.set(ctx);
      this.unreadCount.set(ctx.unread_notifications);
      return ctx;
    } catch {
      return this.context();
    }
  }

  async loadSettings(): Promise<void> {
    if (!this.auth.getToken()) return;
    try {
      const s = await firstValueFrom(this.http.get<SettingsResponse>(apiUrl('/api/settings')));
      this.prefs.set(mapSettingsToPrefs(s));
    } catch {
      // keep existing prefs on transient failure
    }
  }

  private applyTheme(t: Prefs['theme']) {
    const dark = t === 'Dark' || (t === 'Auto' && !!this.mq?.matches);
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
  }

  async savePrefs(p: Prefs): Promise<{ ok: true } | { ok: false; error: string }> {
    const defaultPage = DEFAULT_PAGES.find(d => d.label === p.defaultPage)?.apiValue ?? 'business-overview';
    const payload = {
      appearance: {
        language: 'en',
        time_zone: p.timeZone,
        date_format: DATE_FMT_TO_API[p.dateFormat] ?? 'DD/MM/YYYY',
        default_page: defaultPage,
        theme: THEME_TO_API[p.theme] ?? 'light',
        show_tips: p.showTips,
      },
      notifications: {
        analysis_results: { in_app: p.notif.analysis.app, email: p.notif.analysis.email },
        personalized_recommendations: { in_app: p.notif.recommendations.app, email: p.notif.recommendations.email },
        team_activity: { in_app: p.notif.team.app, email: p.notif.team.email },
        product_news: { in_app: p.notif.news.app, email: p.notif.news.email },
      },
    };
    try {
      const res = await firstValueFrom(this.http.patch<SettingsResponse>(apiUrl('/api/settings'), payload));
      this.prefs.set(mapSettingsToPrefs(res));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not save preferences.').message };
    }
  }

  async resetPrefs(): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const res = await firstValueFrom(this.http.post<SettingsResponse>(apiUrl('/api/settings/reset'), {}));
      this.prefs.set(mapSettingsToPrefs(res));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not reset preferences.').message };
    }
  }

  async loadNotifications(filter: 'all' | 'unread' = 'all'): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const res = await firstValueFrom(this.http.get<NotificationsResponse>(apiUrl(`/api/notifications?filter=${filter}`)));
      if (filter === 'all') {
        this.notifications.set(res.items.map(mapNotificationItem));
        this.notificationsLoaded.set(true);
      }
      this.unreadCount.set(res.unread);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load notifications.').message };
    }
  }

  async markRead(id: number): Promise<void> {
    try {
      const updated = await firstValueFrom(this.http.post<NotificationItemDto>(apiUrl(`/api/notifications/${id}/read`), {}));
      const mapped = mapNotificationItem(updated);
      this.notifications.update(list => list.map(n => (n.id === id ? mapped : n)));
      this.unreadCount.set(this.notifications().filter(n => !n.read).length);
    } catch {
      // ignore non-fatal read update failure
    }
  }

  async markAllRead(): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      await firstValueFrom(this.http.post<{ unread: number }>(apiUrl('/api/notifications/read-all'), {}));
      this.notifications.update(list => list.map(n => ({ ...n, read: true })));
      this.unreadCount.set(0);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not mark notifications as read.').message };
    }
  }

  async loadRecommendations(status?: RecStatus): Promise<{ ok: true; data: RecommendationsResponse } | { ok: false; error: string }> {
    const query = status ? `?status=${status}` : '';
    try {
      const res = await firstValueFrom(this.http.get<RecommendationsResponse>(apiUrl(`/api/recommendations${query}`)));
      this.recommendations.set(res.items ?? []);
      this.recommendationsNote.set(res.note ?? '');
      this.recommendationsLoaded.set(true);
      return { ok: true, data: res };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load recommendations.').message };
    }
  }

  async setRecStatus(id: number, status: RecStatus): Promise<{ ok: true; item: RecommendationItemDto } | { ok: false; error: string }> {
    try {
      const updated = await firstValueFrom(
        this.http.patch<RecommendationItemDto>(apiUrl(`/api/recommendations/${id}`), { status }),
      );
      this.recommendations.update(list => list.map(r => (r.id === id ? updated : r)));
      return { ok: true, item: updated };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not update recommendation status.').message };
    }
  }

  async getRecommendationPlan(id: number): Promise<{ ok: true; plan: RecommendationPlanResponse } | { ok: false; error: string }> {
    try {
      const plan = await firstValueFrom(this.http.get<RecommendationPlanResponse>(apiUrl(`/api/recommendations/${id}`)));
      return { ok: true, plan };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load recommendation plan.').message };
    }
  }

  async markPlanReviewed(id: number): Promise<{ ok: true; data: PlanReviewedResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.post<PlanReviewedResponse>(apiUrl(`/api/recommendations/${id}/plan-reviewed`), {}));
      this.recommendations.update(list => list.map(r => (r.id === id ? data.recommendation : r)));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not mark plan as reviewed.').message };
    }
  }

  async getSecurity(): Promise<{ ok: true; data: SecurityResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<SecurityResponse>(apiUrl('/api/security')));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load security settings.').message };
    }
  }

  async signOutOthers(): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
    try {
      const res = await firstValueFrom(this.http.post<SignOutOthersResponse>(apiUrl('/api/security/sign-out-others'), {}));
      this.auth.replaceToken(res.access_token);
      return { ok: true, message: res.message };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not sign out other sessions.').message };
    }
  }

  async getSegmentsExportPreview(): Promise<{ ok: true; data: SegmentsExportPreviewResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<SegmentsExportPreviewResponse>(apiUrl('/api/export/segments/preview')));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load CSV preview.').message };
    }
  }

  async downloadSegmentsCsv(): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const resp = await firstValueFrom(
        this.http.get(apiUrl('/api/export/segments.csv'), { responseType: 'blob', observe: 'response' }),
      );
      this.saveBlob(resp.body, this.filenameFromDisposition(resp.headers.get('content-disposition'), 'athar_segments.csv'));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not download CSV export.').message };
    }
  }

  async getPreferencesExportPreview(): Promise<{ ok: true; data: PreferencesExportPreviewResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<PreferencesExportPreviewResponse>(apiUrl('/api/export/preferences/preview')));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load preferences preview.').message };
    }
  }

  async downloadPreferencesJson(): Promise<{ ok: true } | { ok: false; error: string }> {
    try {
      const resp = await firstValueFrom(
        this.http.get(apiUrl('/api/export/preferences.json'), { responseType: 'blob', observe: 'response' }),
      );
      this.saveBlob(resp.body, this.filenameFromDisposition(resp.headers.get('content-disposition'), 'athar_workspace_preferences.json'));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not download preferences JSON.').message };
    }
  }

  async getHelpContent(): Promise<{ ok: true; data: HelpResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(this.http.get<HelpResponse>(apiUrl('/api/help')));
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not load help content.').message };
    }
  }

  async sendFeedback(kind: 'support' | 'feedback', message: string): Promise<{ ok: true; data: FeedbackResponse } | { ok: false; error: string }> {
    try {
      const data = await firstValueFrom(
        this.http.post<FeedbackResponse>(apiUrl('/api/help/feedback'), { kind, message: message.trim() }),
      );
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not send message.').message };
    }
  }

  private filenameFromDisposition(header: string | null, fallback: string): string {
    if (!header) return fallback;
    const match = /filename="([^"]+)"/.exec(header);
    return match?.[1] ?? fallback;
  }

  private saveBlob(blob: Blob | null, filename: string) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  day(iso: string | null | undefined) {
    return fmtDay(iso, this.prefs().dateFormat as DateFmt);
  }

  stamp(iso: string | null | undefined) {
    return fmtTimestamp(iso, this.prefs().timeZone, this.prefs().dateFormat as DateFmt);
  }
}
