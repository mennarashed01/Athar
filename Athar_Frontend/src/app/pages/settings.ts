import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { HelpResponse, SecurityResponse } from '../core/api.types';
import { AuthService } from '../core/auth.service';
import { SEGMENT_INFO } from '../core/content';
import { DataService } from '../core/data.service';
import { DialogsService } from '../core/dialogs.service';
import { fmtDec, fmtInt } from '../core/format';
import { ModalService } from '../core/modal.service';
import { Prefs } from '../core/models';
import { DEFAULT_PAGES, WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

type Tab = 'profile' | 'appearance' | 'notifications' | 'security' | 'data' | 'help';
type NotifKey = keyof Prefs['notif'];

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
  profileErrors = signal<{ name?: string; email?: string; form?: string }>({});
  savingProfile = signal(false);

  // appearance + notifications
  draft = signal<Prefs>(structuredClone(this.ws.prefs()));
  savingPrefs = signal(false);
  prefsError = signal<string | null>(null);
  pages = DEFAULT_PAGES;
  dateFormats: Prefs['dateFormat'][] = ['DD / MM / YYYY', 'MM / DD / YYYY', 'YYYY / MM / DD'];
  themes: Prefs['theme'][] = ['Light', 'Dark', 'Auto'];
  notifRows: { key: NotifKey; title: string; text: string }[] = [
    { key: 'analysis', title: 'Analysis results', text: 'Know when customer analysis is ready.' },
    { key: 'recommendations', title: 'Personalized recommendations', text: 'Receive suggestions for your customer segments.' },
    { key: 'team', title: 'Team activity', text: 'Get updates about workspace access and settings.' },
    { key: 'news', title: 'Product news & updates', text: 'Stay up to date with the latest features.' },
  ];

  // security
  security = signal<SecurityResponse | null>(null);

  // help
  helpContent = signal<HelpResponse | null>(null);
  openFaq = signal<number | null>(null);
  faqs = computed(() => {
    const h = this.helpContent();
    if (h?.faq?.length) return h.faq.map(f => ({ q: f.question, a: [f.answer] }));
    return [
      { q: 'What does each customer segment mean?', a: ['Champions order often, bought recently and spend the most. Loyal customers place repeat orders. At Risk customers order less often and spend less. Lost customers haven\'t ordered in a long time.'] },
      { q: 'Can I upload my own dataset?', a: ['Yes. Data upload accepts a CSV with one row per invoice line (InvoiceNo, InvoiceDate, Quantity, UnitPrice, CustomerID), up to 50 MB.'] },
    ];
  });
  helpCards = computed(() => {
    const h = this.helpContent();
    if (h?.cards?.length) return h.cards.map(c => ({ title: c.title, text: c.description, link: c.cta, id: c.key }));
    return [
      { title: 'Help center', text: 'Learn how to use your dashboard.', link: 'Browse guides', id: 'help_center' },
      { title: 'Understand RFM', text: 'Explore the meaning of your metrics.', link: 'Explore RFM', id: 'rfm' },
      { title: 'Contact support', text: 'Get help with a workspace issue.', link: 'Contact team', id: 'support' },
      { title: 'Send feedback', text: 'Share an idea to improve Athar.', link: 'Share feedback', id: 'feedback' },
    ];
  });

  currentDataset = this.data.currentDataset;
  sessionInfo = computed(() => this.security()?.sessions.current.device ?? 'Current browser session');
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
    effect(() => {
      const t = this.tab();
      untracked(() => {
        if (t === 'security') void this.loadSecurity();
        if (t === 'data') void this.data.loadCurrentDataset();
        if (t === 'help') void this.loadHelp();
      });
    });
  }

  private async loadSecurity() {
    const res = await this.ws.getSecurity();
    if (res.ok) this.security.set(res.data);
  }

  private async loadHelp() {
    if (this.helpContent()) return;
    const res = await this.ws.getHelpContent();
    if (res.ok) this.helpContent.set(res.data);
  }

  go(t: Tab) { void this.router.navigate([], { queryParams: { tab: t }, replaceUrl: true }); }

  setProfile(k: 'name' | 'email' | 'role' | 'about', v: string) {
    this.profile.update(p => ({ ...p, [k]: v }));
  }

  async saveProfile() {
    if (this.savingProfile()) return;
    const p = this.profile();
    const errs: { name?: string; email?: string; form?: string } = {};
    if (!p.name.trim()) errs.name = 'Full name is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(p.email.trim())) errs.email = 'Use a valid email, such as name@example.com.';
    this.profileErrors.set(errs);
    if (errs.name || errs.email) return;

    this.savingProfile.set(true);
    try {
      const r = await this.auth.updateProfile({ name: p.name, email: p.email, role: p.role, about: p.about });
      if (!r.ok) {
        if (r.field === 'email') this.profileErrors.set({ email: r.error });
        else if (r.field === 'name') this.profileErrors.set({ name: r.error });
        else this.profileErrors.set({ form: r.error });
        return;
      }
      this.modal.info('Profile saved', [{ type: 'p', text: 'Your profile details were updated.' }], { label: 'Done' });
    } finally {
      this.savingProfile.set(false);
    }
  }

  setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) { this.draft.update(d => ({ ...d, [k]: v })); }
  setNotif(k: NotifKey, ch: 'app' | 'email', v: boolean) {
    this.draft.update(d => ({ ...d, notif: { ...d.notif, [k]: { ...d.notif[k], [ch]: v } } }));
  }

  async savePrefs() {
    if (this.savingPrefs()) return;
    this.savingPrefs.set(true);
    this.prefsError.set(null);
    try {
      const res = await this.ws.savePrefs(structuredClone(this.draft()));
      if (!res.ok) {
        this.prefsError.set(res.error);
        return;
      }
      this.modal.info('Preferences saved', [{ type: 'p', text: 'Your appearance and notification settings were updated.' }], { label: 'Done' });
    } finally {
      this.savingPrefs.set(false);
    }
  }

  // security
  changePassword() {
    const minLen = this.security()?.password.min_length ?? 12;
    this.modal.open({
      title: 'Change password',
      blocks: [{ type: 'lines', lines: [`Use a unique password with at least ${minLen} characters. The new password and confirmation must match.`] }],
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
    const msg = this.security()?.two_factor.message ?? 'Not available yet; two-factor authentication has not been enabled.';
    this.modal.info('Two-factor authentication', [
      { type: 'p', text: 'Setup requires an authenticator app, a verification code and saved recovery codes.' },
      { type: 'p', text: msg },
    ], { label: 'Back to security' });
  }

  async sessions() {
    const res = await this.ws.getSecurity();
    const sec = res.ok ? res.data : this.security();
    if (sec) this.security.set(sec);
    this.modal.info('Active sessions', [
      { type: 'lines', lines: [sec?.sessions.current.device ?? this.sessionInfo(), 'Current session'] },
      { type: 'p', text: sec?.sessions.note ?? "Only your current session is listed. Use 'Sign out other devices' to end all others." },
    ], { label: 'Back to security' });
  }

  signOutOthers() {
    this.modal.open({
      title: 'Sign out other devices?',
      blocks: [{ type: 'p', text: 'End other sessions while keeping this session open. Your dataset will not change.' }],
      actions: [
        {
          label: 'Continue', kind: 'primary',
          run: async () => {
            const res = await this.ws.signOutOthers();
            if (!res.ok) return res.error;
            this.modal.info('Sessions updated', [{ type: 'p', text: res.message }], { label: 'Back to security' });
            return false;
          },
        },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  // data
  rerunNav() { this.dialogs.go('/app/upload'); }
  details() { void this.dialogs.datasetDetails(); }

  async rerun() {
    const res = await this.data.rerun();
    if (res.ok) {
      void this.router.navigateByUrl('/app/upload');
    } else {
      this.modal.info(
        'Re-run unavailable',
        [{ type: 'p', text: res.error }],
        { label: 'Upload new dataset', run: () => this.dialogs.go('/app/upload') },
      );
    }
  }

  async previewCsv() {
    const res = await this.ws.getSegmentsExportPreview();
    if (!res.ok) {
      this.modal.info('CSV preview unavailable', [{ type: 'p', text: res.error }]);
      return;
    }
    const { columns, rows } = res.data;
    const blocks: import('../core/modal.service').ModalBlock[] = [
      { type: 'p', text: columns.slice(0, 4).join(' · ') },
    ];
    for (const r of rows) {
      blocks.push({ type: 'lines', lines: [String(r[0]), `${fmtInt(Number(r[1]))} customers · ${r[4]}% revenue · ${fmtDec(Number(r[6]))} avg. orders`] });
    }
    this.modal.open({
      title: 'Analysis CSV preview',
      blocks,
      actions: [
        {
          label: 'Download CSV', kind: 'primary', keepOpen: true,
          run: async () => {
            const dl = await this.ws.downloadSegmentsCsv();
            if (!dl.ok) return dl.error;
            return false;
          },
        },
        { label: 'Back to data settings', kind: 'secondary' },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  async previewJson() {
    const res = await this.ws.getPreferencesExportPreview();
    if (!res.ok) {
      this.modal.info('JSON preview unavailable', [{ type: 'p', text: res.error }]);
      return;
    }
    const p = res.data;
    this.modal.open({
      title: 'Preferences JSON preview',
      blocks: [
        { type: 'lines', lines: [`Workspace: ${p.workspace}`, p.appearance.time_zone, p.appearance.date_format, `${p.appearance.theme} theme`] },
        { type: 'p', text: 'The export includes display and notification preferences, not customer records or passwords.' },
      ],
      actions: [
        {
          label: 'Download JSON', kind: 'primary', keepOpen: true,
          run: async () => {
            const dl = await this.ws.downloadPreferencesJson();
            if (!dl.ok) return dl.error;
            return false;
          },
        },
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
          run: async () => {
            const res = await this.ws.resetPrefs();
            if (!res.ok) return res.error;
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
    if (id === 'help_center' || id === 'guides') {
      void this.dialogs.usingAthar();
    } else if (id === 'rfm') {
      if (this.data.hasAnalysis()) {
        this.dialogs.go('/app/analysis');
      } else {
        const items = this.helpContent()?.rfm.items ?? [];
        if (items.length) {
          this.modal.info(
            this.helpContent()!.rfm.title,
            items.map(i => ({ type: 'p' as const, text: `${i.name}: ${i.meaning}` })),
            { label: 'Upload sales CSV', run: () => this.dialogs.go('/app/upload') },
          );
        } else {
          this.dialogs.go('/app/upload');
        }
      }
    } else if (id === 'support') {
      this.dialogs.helpFeedback('support', this.helpContent()?.privacy_note);
    } else {
      this.dialogs.helpFeedback('feedback', this.helpContent()?.privacy_note);
    }
  }

  info = SEGMENT_INFO;
}
