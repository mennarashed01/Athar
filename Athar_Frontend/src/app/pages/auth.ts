import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { AccountType } from '../core/models';
import { ModalService } from '../core/modal.service';
import { DEFAULT_PAGES, WorkspaceService } from '../core/workspace.service';
import { IconComponent } from '../ui/icon';

@Component({
  selector: 'app-auth-page',
  imports: [FormsModule, RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth.html',
  styleUrl: './auth.css',
})
export class AuthPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  private ws = inject(WorkspaceService);
  private modal = inject(ModalService);
  mode = signal<'login' | 'signup'>(inject(ActivatedRoute).snapshot.data['mode'] ?? 'login');

  roles: AccountType[] = ['Data analyst', 'Business owner', 'Marketing'];
  role = signal<AccountType>('Business owner');
  name = '';
  email = '';
  password = '';
  remember = true;
  show = signal(false);
  busy = signal(false);
  emailError = signal('');
  passError = signal('');
  nameError = signal('');
  formError = signal('');

  switchMode(m: 'login' | 'signup') {
    this.mode.set(m);
    this.clearErrors();
    void this.router.navigateByUrl('/' + m, { replaceUrl: true });
  }

  private clearErrors() {
    this.emailError.set(''); this.passError.set(''); this.nameError.set(''); this.formError.set('');
  }

  async submit(ev: Event) {
    ev.preventDefault();
    if (this.busy()) return;
    this.clearErrors();
    let bad = false;
    if (this.mode() === 'signup' && !this.name.trim()) { this.nameError.set('Enter your full name.'); bad = true; }
    if (!AuthService.validEmail(this.email)) { this.emailError.set('Enter a valid email address, like name@example.com.'); bad = true; }
    if (!this.password) { this.passError.set(this.mode() === 'login' ? 'Enter your password.' : 'Create a password.'); bad = true; }
    if (this.mode() === 'signup' && this.password && this.password.length < 8) {
      this.passError.set('Use at least 8 characters.');
      bad = true;
    }
    if (bad) return;
    this.busy.set(true);
    try {
      if (this.mode() === 'login') {
        const r = await this.auth.login(this.email, this.password, this.remember, this.role());
        if (!r.ok) {
          if (r.field === 'email') this.emailError.set(r.error);
          else if (r.field === 'password') this.passError.set(r.error);
          else this.formError.set(r.error);
          return;
        }
      } else {
        const r = await this.auth.signup({ name: this.name, email: this.email, password: this.password, accountType: this.role() });
        if (!r.ok) {
          if (r.field === 'email') this.emailError.set(r.error);
          else if (r.field === 'password') this.passError.set(r.error);
          else if (r.field === 'name') this.nameError.set(r.error);
          else this.formError.set(r.error);
          return;
        }
      }
      await this.ws.reloadNow();
      const page = DEFAULT_PAGES.find(p => p.label === this.ws.prefs().defaultPage) ?? DEFAULT_PAGES[0];
      await this.router.navigateByUrl(page.route);
    } finally {
      this.busy.set(false);
    }
  }

  forgot() {
    this.stepEmail(this.email);
  }

  private stepEmail(prefill: string) {
    this.modal.open({
      title: 'Reset your password',
      blocks: [{ type: 'lines', lines: ['Enter the email linked to your account.'] }],
      fields: [{ key: 'email', label: 'Work email', type: 'email', icon: 'mail', value: prefill }],
      actions: [
        {
          label: 'Continue', kind: 'primary',
          run: async v => {
            if (!AuthService.validEmail(v['email'])) return 'Enter a valid email address, like name@example.com.';
            const res = await this.auth.forgotPassword(v['email']);
            if (!res.ok) return res.error;
            this.stepConfirm(v['email'].trim(), res.message, res.devResetToken);
            return false;
          },
        },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  private stepConfirm(email: string, message: string, devResetToken: string | null) {
    const blocks: import('../core/modal.service').ModalBlock[] = [{ type: 'p', text: message }];
    if (!devResetToken) {
      blocks.push({ type: 'p', text: 'If you have a password reset token, continue to enter it with your new password.' });
    }
    this.modal.open({
      title: 'Check your email',
      blocks,
      actions: [
        { label: 'Reset password', kind: 'primary', run: () => { this.stepNew(devResetToken ?? ''); return false; } },
        { label: 'Try another email', kind: 'secondary', run: () => { this.stepEmail(email); return false; } },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }

  private stepNew(prefillToken: string) {
    this.modal.open({
      title: 'New password',
      blocks: [{ type: 'lines', lines: ['Use a unique password with at least 12 characters. Both fields must match.'] }],
      fields: [
        { key: 'token', label: 'Reset token', type: 'text', icon: 'lock', value: prefillToken },
        { key: 'a', label: 'New password', type: 'password', icon: 'lock', value: '' },
        { key: 'b', label: 'Confirm new password', type: 'password', icon: 'lock', value: '' },
      ],
      actions: [
        {
          label: 'Update password', kind: 'primary',
          run: async v => {
            const r = await this.auth.resetPassword(v['token'], v['a'], v['b']);
            if (!r.ok) return r.error;
            this.modal.info('Password updated', [{ type: 'p', text: 'Password updated. You can log in now.' }], { label: 'Back to log in' });
            return false;
          },
        },
        { label: 'Close', kind: 'ghost' },
      ],
    });
  }
}
