import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { DateFmt, fmtDay, fmtTimestamp } from './format';
import { AppNotification, Prefs, RecStatus } from './models';
import { readJson, writeJson } from './storage';

export const TIME_ZONES = [
  'Africa/Cairo', 'UTC', 'Europe/London', 'Europe/Paris', 'Europe/Istanbul', 'Asia/Riyadh', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Tokyo', 'Australia/Sydney', 'America/New_York', 'America/Chicago', 'America/Los_Angeles',
];

export const DEFAULT_PAGES: { label: string; route: string }[] = [
  { label: 'Business overview', route: '/app/overview' },
  { label: 'Customer analysis', route: '/app/analysis' },
  { label: 'Segment profiles', route: '/app/segments' },
  { label: 'Recommendations', route: '/app/recommendations' },
  { label: 'Data upload', route: '/app/upload' },
];

export function defaultPrefs(): Prefs {
  let tz = 'Africa/Cairo';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch { /* keep default */ }
  return {
    language: 'English',
    timeZone: tz,
    dateFormat: 'DD / MM / YYYY',
    defaultPage: 'Business overview',
    theme: 'Light',
    showTips: true,
    notif: {
      analysis: { app: true, email: true },
      recommendations: { app: true, email: true },
      team: { app: true, email: false },
      news: { app: false, email: false },
    },
  };
}

const uid = () => Math.random().toString(36).slice(2, 10);

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private auth = inject(AuthService);

  readonly prefs = signal<Prefs>(defaultPrefs());
  readonly notifications = signal<AppNotification[]>([]);
  readonly recs = signal<Record<string, RecStatus>>({});
  readonly unread = computed(() => this.notifications().filter(n => !n.read).length);
  readonly timeZones = computed(() => {
    const tz = this.prefs().timeZone;
    return TIME_ZONES.includes(tz) ? TIME_ZONES : [tz, ...TIME_ZONES];
  });

  private mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

  constructor() {
    this.load(this.auth.user()?.id ?? null);
    let first = true;
    effect(() => {
      const id = this.auth.user()?.id ?? null;
      untracked(() => {
        if (first) { first = false; return; }
        this.load(id);
      });
    });
    effect(() => {
      const t = this.prefs().theme;
      this.applyTheme(t);
    });
    this.mq?.addEventListener?.('change', () => this.applyTheme(this.prefs().theme));
  }

  /** Load the signed-in user's saved workspace right away (used right after login). */
  reloadNow() {
    this.load(this.auth.user()?.id ?? null);
  }

  private key(name: string) {
    return `athar.u.${this.auth.user()?.id}.${name}`;
  }

  private load(id: string | null) {
    if (!id) {
      this.prefs.set(defaultPrefs());
      this.notifications.set([]);
      this.recs.set({});
      return;
    }
    const p = readJson<Prefs | null>(`athar.u.${id}.prefs`, null);
    this.prefs.set(p ? { ...defaultPrefs(), ...p, notif: { ...defaultPrefs().notif, ...p.notif } } : defaultPrefs());
    let notes = readJson<AppNotification[] | null>(`athar.u.${id}.notifications`, null);
    if (notes === null) {
      notes = [{
        id: uid(),
        title: 'Welcome to Athar',
        body: 'Start with your business overview, then explore customer segments and insights.',
        time: this.auth.user()?.createdAt ?? new Date().toISOString(),
        read: false,
        linkLabel: 'Open overview',
        route: '/app/overview',
      }];
      writeJson(`athar.u.${id}.notifications`, notes);
    }
    this.notifications.set(notes);
    this.recs.set(readJson<Record<string, RecStatus>>(`athar.u.${id}.recs`, {}));
  }

  private applyTheme(t: Prefs['theme']) {
    const dark = t === 'Dark' || (t === 'Auto' && !!this.mq?.matches);
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light';
  }

  savePrefs(p: Prefs) {
    this.prefs.set(p);
    writeJson(this.key('prefs'), p);
  }

  resetPrefs() {
    this.savePrefs(defaultPrefs());
  }

  notify(category: 'analysis' | 'recommendations', n: Omit<AppNotification, 'id' | 'read' | 'time'>) {
    if (!this.auth.user() || !this.prefs().notif[category].app) return;
    const full: AppNotification = { ...n, id: uid(), read: false, time: new Date().toISOString() };
    const list = [full, ...this.notifications()];
    this.notifications.set(list);
    writeJson(this.key('notifications'), list);
  }

  markRead(id: string) {
    const list = this.notifications().map(n => (n.id === id ? { ...n, read: true } : n));
    this.notifications.set(list);
    writeJson(this.key('notifications'), list);
  }

  markAllRead() {
    const list = this.notifications().map(n => ({ ...n, read: true }));
    this.notifications.set(list);
    writeJson(this.key('notifications'), list);
  }

  recStatus(seg: string): RecStatus {
    return this.recs()[seg] ?? 'new';
  }

  setRec(seg: string, s: RecStatus) {
    const next = { ...this.recs(), [seg]: s };
    this.recs.set(next);
    writeJson(this.key('recs'), next);
  }

  clearRecs() {
    this.recs.set({});
    writeJson(this.key('recs'), {});
  }

  day(iso: string) {
    return fmtDay(iso, this.prefs().dateFormat as DateFmt);
  }

  stamp(iso: string) {
    return fmtTimestamp(iso, this.prefs().timeZone, this.prefs().dateFormat as DateFmt);
  }
}
