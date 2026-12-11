import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt } from '../core/format';
import { ModalService } from '../core/modal.service';
import { Prefs } from '../core/models';
import { csvEscape, downloadText } from '../core/util';
import { DEFAULT_PAGES, WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

type Tab = 'profile' | 'appearance' | 'notifications' | 'security' | 'data' | 'help';
type NotifKey = keyof Prefs['notif'];

function browserInfo(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Your browser';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'this device';
  return `${browser} on ${os}`;
}

@Component({
  selector: 'app-settings',
  imports: [FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.html',
  styleUrl: './settings.css',
})
export class SettingsPage {
  auth = inject(AuthService);
  data = inject(DataService);
  ws = inject(WorkspaceService);
  private modal = inject(ModalService);
  private dialogs = inject(DialogsService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  fmtInt = fmtInt; fmtDec = fmtDec;
  tabs: { key: Tab; label: string; icon: string }[] = [
    { key: 'profile', label: 'Profile', icon: 'user' },
    { key: 'appearance', label: 'Appearance', icon: 'sun' },
    { key: 'notifications', label: 'Notifications', icon: 'bell' },
    { key: 'security', label: 'Security', icon: 'shield' },
    { key: 'data', label: 'Data Settings', icon: 'database' },
    { key: 'help', label: 'Help & Support', icon: 'help' },
  ];
  tab = toSignal(this.route.queryParamMap.pipe(map(p => (this.tabs.find(t => t.key === p.get('tab'))?.key ?? 'profile') as Tab)), { initialValue: 'profile' as Tab });

  // profile
  profile = signal({ name: '', email: '', role: '', workspace: '', about: '' });
  profileErrors = signal<{ name?: string; email?: string }>({});

  // appearance + notifications
  draft = signal<Prefs>(structuredClone(this.ws.prefs()));
  pages = DEFAULT_PAGES;
  dateFormats: Prefs['dateFormat'][] = ['DD / MM / YYYY', 'MM / DD / YYYY', 'YYYY / MM / DD'];
  themes: Prefs['theme'][] = ['Light', 'Dark', 'Auto'];
  notifRows: { key: NotifKey; title: string; text: string }[] = [
    { key: 'analysis', title: 'Analysis results', text: 'Know when customer analysis is ready' },
    { key: 'recommendations', title: 'Personalized recommendations', text: 'Receive suggestions for your customer segments' },
    { key: 'team', title: 'Team activity', text: 'Get updates about workspace and account settings' },
    { key: 'news', title: 'Product news & updates', text: 'Stay up to date with the latest features' },
  ];

  openFaq = signal<number | null>(null);
  faqs = [
    { q: 'What does each customer segment mean?', a: ['Champions order often, bought recently and spend the most.', 'Loyal customers place repeat orders.', 'At Risk customers order less often and spend less.', "Lost customers haven't ordered in a long time."] },
    { q: 'Can I upload my own dataset?', a: ['Yes. Open Data upload and choose a file with one row per invoice line, with InvoiceNo, InvoiceDate, Quantity, UnitPrice and CustomerID columns.', 'CSV, TSV, TXT, JSON, XML, Excel and ODS files are supported.'] },
  ];
  helpCards = [
    { title: 'Help center', text: 'Learn how to use your dashboard.', link: 'Browse guides', id: 'guides' },
    { title: 'Understand RFM', text: 'Explore the meaning of your metrics.', link: 'Explore RFM', id: 'rfm' },
    { title: 'Contact support', text: 'Get help with a workspace issue.', link: 'Contact team', id: 'contact' },
    { title: 'Send feedback', text: 'Share an idea to improve Athar.', link: 'Share feedback', id: 'feedback' },
  ];

  a = this.data.analysis;
  sessionInfo = browserInfo();
  tz = computed(() => this.ws.timeZones());

  constructor() {
    effect(() => {
      const u = this.auth.user();
      untracked(() => this.profile.set({ name: u?.name ?? '', email: u?.email ?? '', role: u?.role ?? '', workspace: u?.workspace ?? '', about: u?.about ?? '' }));
    });
    effect(() => {
      const p = this.ws.prefs();
      untracked(() => this.draft.set(structuredClone(p)));
    });
  }

  go(t: Tab) { void this.router.navigate([], { queryParams: { tab: t }, replaceUrl: true }); }

  setProfile(k: 'name' | 'email' | 'role' | 'workspace' | 'about', v: string) {
    this.profile.update(p => ({ ...p, [k]: v }));
  }

  saveProfile() {
    const p = this.profile();
    const errs: { name?: string; email?: string } = {};
    if (!p.name.trim()) errs.name = 'Full name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p.email.trim())) errs.email = 'Use a valid email, such as name@example.com.';
    this.profileErrors.set(errs);
    if (errs.name || errs.email) return;
    const r = this.auth.updateProfile(p);
    if (!r.ok) { this.profileErrors.set({ [r.field === 'email' ? 'email' : 'name']: r.error }); return; }
    this.modal.info('Profile saved', [{ type: 'p', text: 'Your profile details were updated.' }], { label: 'Done' });
  }

  setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) { this.draft.update(d => ({ ...d, [k]: v })); }
  setNotif(k: NotifKey, ch: 'app' | 'email', v: boolean) {
    this.draft.update(d => ({ ...d, notif: { ...d.notif, [k]: { ...d.notif[k], [ch]: v } } }));
  }
  pageLabel(label: string) { return label; }

  savePrefs() {
    this.ws.savePrefs(structuredClone(this.draft()));
    this.modal.info('Preferences saved', [{ type: 'p', text: 'Your choices are saved in this browser for your account.' }], { label: 'Done' });
  }

  // security
  changePassword() {
    this.modal.open({
      title: 'Change password',
      blocks: [{ type: 'lines', lines: ['Use a unique password with at least 8 characters. The new password and confirmation must match.'] }],
      fields: [
        { key: 'cur', label: 'Current password', type: 'password', icon: 'lock', value: '' },
        { key: 'next', label: 'New password', type: 'password', icon: 'lock', value: '' },
        { key: 'conf', label: 'Confirm new password', type: 'password', icon: 'lock', value: '' },
      ],
      actions: [
        {
          label: 'Update password', kind: 'primary',
          run: async v => {
            const r = await this.auth.changePassword(v['cur'], v['next'], v['conf']);
            if (!r.ok) return r.error;
            this.modal.info('Password updated', [{ type: 'p', text: 'Your password was changed. Use it the next time you log in.' }], { label: 'Back to security' });
            return false;
          },
        },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  twoFactor() {
    this.modal.info('Two-factor authentication', [
      { type: 'p', text: 'Setup requires an authenticator app, a verification code and saved recovery codes.' },
      { type: 'p', text: 'Not available yet; two-factor authentication has not been enabled.' },
    ], { label: 'Back to security' });
  }

  sessions() {
    this.modal.info('Active sessions', [
      { type: 'lines', lines: [this.sessionInfo, 'Current session'] },
      { type: 'p', text: 'There are no other sessions. Accounts in Athar are stored in this browser only.' },
    ], { label: 'Back to security' });
  }

  signOutOthers() {
    this.modal.open({
      title: 'Sign out other devices?',
      blocks: [{ type: 'p', text: 'End other sessions while keeping this session open. Your dataset will not change.' }],
      actions: [
        {
          label: 'Continue', kind: 'primary',
          run: () => {
            this.modal.info('No other sessions', [{ type: 'p', text: 'There are no other sessions to end. No device has been signed out.' }], { label: 'Back to security' });
            return false;
          },
        },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  // data
  rerunNav() { this.dialogs.go('/app/upload'); }
  details() { this.dialogs.datasetDetails(); }

  async rerun() {
    const ok = await this.data.rerun();
    if (ok) void this.router.navigateByUrl('/app/upload');
    else this.modal.info('Re-run unavailable', [{ type: 'p', text: 'The original file is no longer stored in this browser. Upload it again to run a new analysis.' }], { label: 'Upload new dataset', run: () => this.dialogs.go('/app/upload') });
  }

  private csv(): string {
    const a = this.a()!;
    const head = ['Segment', 'Customers', 'Customer share %', 'Revenue share %', 'Avg. recency (days)', 'Avg. orders', 'Avg. monetary'];
    const rows = a.segments.map(s => [s.name, Math.round(s.customers), s.customerShare.toFixed(1), s.revenueShare.toFixed(1), s.avgRecency.toFixed(1), s.avgFrequency.toFixed(2), s.avgMonetary.toFixed(2)]);
    return [head, ...rows].map(r => r.map(csvEscape).join(',')).join('\n');
  }

  previewCsv() {
    const a = this.a();
    if (!a) return;
    const blocks: import('../core/modal.service').ModalBlock[] = [
      { type: 'p', text: `Export source: ${a.fileName}` },
      { type: 'p', text: 'Segment - Customers - Revenue share - Avg. orders' },
    ];
    for (const s of a.segments) blocks.push({ type: 'lines', lines: [s.name, `${fmtInt(s.customers)} - ${fmtDec(s.revenueShare, 0)}% - ${fmtDec(s.avgFrequency)}`] });
    this.modal.open({
      title: 'Analysis CSV preview',
      blocks,
      actions: [
        { label: 'Download CSV', kind: 'primary', keepOpen: true, run: () => { downloadText('athar_segments.csv', this.csv()); return false; } },
        { label: 'Back to data settings', kind: 'secondary' },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  previewJson() {
    const p = this.ws.prefs();
    this.modal.open({
      title: 'Preferences JSON preview',
      blocks: [
        { type: 'lines', lines: [p.language, p.timeZone, p.dateFormat, `${p.theme} theme`] },
        { type: 'p', text: 'The export includes display and notification preferences, not customer records or passwords.' },
      ],
      actions: [
        { label: 'Download JSON', kind: 'primary', keepOpen: true, run: () => { downloadText('athar_preferences.json', JSON.stringify(p, null, 2), 'application/json'); return false; } },
        { label: 'Back to data settings', kind: 'secondary' },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  resetPrefs() {
    this.modal.open({
      title: 'Reset workspace preferences?',
      blocks: [{ type: 'p', text: 'Restore display and notification defaults. Your current dataset and analysis will not be deleted.' }],
      actions: [
        {
          label: 'Reset preferences', kind: 'primary',
          run: () => {
            this.ws.resetPrefs();
            this.modal.info('Preferences reset', [{ type: 'p', text: 'Display and notification defaults are restored. Your current dataset and analysis are unchanged.' }], { label: 'Back to settings' });
            return false;
          },
        },
        { label: 'Cancel', kind: 'secondary' },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  help(id: string) {
    if (id === 'guides') this.dialogs.usingAthar();
    else if (id === 'rfm') this.dialogs.go(this.data.hasAnalysis() ? '/app/analysis' : '/app/upload');
    else this.dialogs.helpFeedback();
  }

  info = SEGMENT_INFO;
}
