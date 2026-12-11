import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { apiUrl, parseApiError } from './api.config';
import {
  ApiUser,
  BackendRole,
  ForgotPasswordResponse,
  MessageResponse,
  TokenResponse,
} from './api.types';
import { Account, AccountType } from './models';
import { readJson, removeKey, writeJson } from './storage';

const TOKEN_KEY = 'athar.auth.token';

const ROLE_TO_BACKEND: Record<AccountType, BackendRole> = {
  'Data analyst': 'data_analyst',
  'Business owner': 'business_owner',
  Marketing: 'marketing',
};

const ROLE_FROM_BACKEND: Record<BackendRole, AccountType> = {
  data_analyst: 'Data analyst',
  business_owner: 'Business owner',
  marketing: 'Marketing',
};

export function mapApiUser(u: ApiUser): Account {
  const accountType = ROLE_FROM_BACKEND[u.role] ?? 'Business owner';
  return {
    id: u.id,
    name: u.full_name,
    email: u.email,
    accountType,
    role: u.job_title ?? accountType,
    workspace: u.workspace,
    about: u.about ?? '',
    createdAt: u.created_at,
  };
}

export type AuthResult = { ok: true } | { ok: false; error: string; field?: 'email' | 'password' | 'name' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  private tokenSignal = signal<string | null>(
    readJson<string | null>(TOKEN_KEY, null, false) ?? readJson<string | null>(TOKEN_KEY, null, true),
  );
  private rememberToken = readJson<string | null>(TOKEN_KEY, null, false) !== null;
  private userSignal = signal<Account | null>(null);
  private initPromise: Promise<boolean> | null = null;

  readonly user = this.userSignal.asReadonly();
  readonly loggedIn = computed(() => !!this.tokenSignal() && !!this.userSignal());
  readonly hasToken = computed(() => !!this.tokenSignal());
  readonly firstName = computed(() => (this.user()?.name ?? '').trim().split(/\s+/)[0] ?? '');
  readonly initial = computed(() => (this.user()?.name ?? '?').trim().charAt(0).toUpperCase());

  constructor() {
    if (this.tokenSignal()) {
      void Promise.resolve().then(() => this.ensureInitialized());
    }
  }

  getToken(): string | null {
    return this.tokenSignal();
  }

  static validEmail(v: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  }

  async ensureInitialized(): Promise<boolean> {
    if (!this.tokenSignal()) return false;
    if (this.userSignal()) return true;
    if (!this.initPromise) {
      this.initPromise = this.fetchMe().finally(() => {
        this.initPromise = null;
      });
    }
    return this.initPromise;
  }

  private async fetchMe(): Promise<boolean> {
    if (!this.tokenSignal()) return false;
    try {
      const apiUser = await firstValueFrom(this.http.get<ApiUser>(apiUrl('/api/users/me')));
      this.userSignal.set(mapApiUser(apiUser));
      return true;
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed.isUnauthorized) {
        this.clearSession();
      }
      return false;
    }
  }

  async refreshUser(): Promise<Account | null> {
    if (!this.tokenSignal()) return null;
    try {
      const apiUser = await firstValueFrom(this.http.get<ApiUser>(apiUrl('/api/users/me')));
      const mapped = mapApiUser(apiUser);
      this.userSignal.set(mapped);
      return mapped;
    } catch {
      return this.userSignal();
    }
  }

  private saveSession(token: string, user: ApiUser, remember: boolean) {
    removeKey(TOKEN_KEY);
    this.rememberToken = remember;
    writeJson(TOKEN_KEY, token, !remember);
    this.tokenSignal.set(token);
    this.userSignal.set(mapApiUser(user));
  }

  replaceToken(token: string) {
    removeKey(TOKEN_KEY);
    writeJson(TOKEN_KEY, token, !this.rememberToken);
    this.tokenSignal.set(token);
  }

  private clearSession() {
    removeKey(TOKEN_KEY);
    this.tokenSignal.set(null);
    this.userSignal.set(null);
  }

  handleUnauthorized() {
    this.clearSession();
  }

  logout() {
    this.clearSession();
  }

  async signup(p: { name: string; email: string; password: string; accountType: AccountType }): Promise<AuthResult> {
    if (!p.name.trim()) return { ok: false, error: 'Enter your full name.', field: 'name' };
    if (!AuthService.validEmail(p.email)) return { ok: false, error: 'Enter a valid email address, like name@example.com.', field: 'email' };
    if (p.password.length < 8) return { ok: false, error: 'Use at least 8 characters.', field: 'password' };

    try {
      const res = await firstValueFrom(
        this.http.post<TokenResponse>(apiUrl('/api/auth/signup'), {
          full_name: p.name.trim(),
          email: p.email.trim().toLowerCase(),
          password: p.password,
          role: ROLE_TO_BACKEND[p.accountType],
        }),
      );
      this.saveSession(res.access_token, res.user, true);
      return { ok: true };
    } catch (err) {
      const parsed = parseApiError(err, 'Could not create your account. Please try again.');
      if (parsed.status === 409) return { ok: false, error: parsed.message, field: 'email' };
      if (parsed.fieldErrors['email']) return { ok: false, error: parsed.fieldErrors['email'], field: 'email' };
      if (parsed.fieldErrors['password']) return { ok: false, error: parsed.fieldErrors['password'], field: 'password' };
      if (parsed.fieldErrors['full_name']) return { ok: false, error: parsed.fieldErrors['full_name'], field: 'name' };
      return { ok: false, error: parsed.message };
    }
  }

  async login(email: string, password: string, remember: boolean, accountType: AccountType): Promise<AuthResult> {
    try {
      const res = await firstValueFrom(
        this.http.post<TokenResponse>(apiUrl('/api/auth/login'), {
          email: email.trim().toLowerCase(),
          password,
          role: ROLE_TO_BACKEND[accountType],
          remember_me: remember,
        }),
      );
      this.saveSession(res.access_token, res.user, remember);
      return { ok: true };
    } catch (err) {
      const parsed = parseApiError(err, 'We could not log you in. Check your email and password, then try again.');
      if (parsed.fieldErrors['email']) return { ok: false, error: parsed.fieldErrors['email'], field: 'email' };
      if (parsed.fieldErrors['password']) return { ok: false, error: parsed.fieldErrors['password'], field: 'password' };
      return { ok: false, error: parsed.message };
    }
  }

  async updateProfile(patch: Partial<Pick<Account, 'name' | 'email' | 'role' | 'about'>>): Promise<AuthResult> {
    const u = this.user();
    if (!u) return { ok: false, error: 'Not signed in.' };
    if (patch.name !== undefined && !patch.name.trim()) return { ok: false, error: 'Full name is required.', field: 'name' };
    if (patch.email !== undefined && !AuthService.validEmail(patch.email)) {
      return { ok: false, error: 'Use a valid email, such as name@example.com.', field: 'email' };
    }

    const body: Record<string, string> = {};
    if (patch.name !== undefined) body['full_name'] = patch.name.trim();
    if (patch.email !== undefined) body['email'] = patch.email.trim().toLowerCase();
    if (patch.role !== undefined && patch.role.trim()) body['job_title'] = patch.role.trim();
    if (patch.about !== undefined) body['about'] = patch.about;

    try {
      const updated = await firstValueFrom(this.http.patch<ApiUser>(apiUrl('/api/users/me'), body));
      this.userSignal.set(mapApiUser(updated));
      return { ok: true };
    } catch (err) {
      const parsed = parseApiError(err, 'Could not update profile.');
      if (parsed.status === 409 || parsed.fieldErrors['email']) {
        return { ok: false, error: parsed.fieldErrors['email'] || parsed.message, field: 'email' };
      }
      if (parsed.fieldErrors['full_name']) return { ok: false, error: parsed.fieldErrors['full_name'], field: 'name' };
      return { ok: false, error: parsed.message };
    }
  }

  async changePassword(current: string, next: string, confirm: string): Promise<AuthResult> {
    if (!this.user()) return { ok: false, error: 'Not signed in.' };
    if (!current) return { ok: false, error: 'Enter your current password.', field: 'password' };
    if (next.length < 12) return { ok: false, error: 'Use a password with at least 12 characters.', field: 'password' };
    if (next !== confirm) return { ok: false, error: 'The new password and confirmation must match.', field: 'password' };

    try {
      await firstValueFrom(
        this.http.post<MessageResponse>(apiUrl('/api/auth/change-password'), {
          current_password: current,
          new_password: next,
          confirm_password: confirm,
        }),
      );
      return { ok: true };
    } catch (err) {
      const parsed = parseApiError(err, 'Could not update password.');
      return { ok: false, error: parsed.message, field: 'password' };
    }
  }

  async forgotPassword(email: string): Promise<{ ok: true; message: string; devResetToken: string | null } | { ok: false; error: string }> {
    try {
      const res = await firstValueFrom(
        this.http.post<ForgotPasswordResponse>(apiUrl('/api/auth/forgot-password'), {
          email: email.trim().toLowerCase(),
        }),
      );
      return { ok: true, message: res.message, devResetToken: res.dev_reset_token ?? null };
    } catch (err) {
      return { ok: false, error: parseApiError(err, 'Could not start password reset.').message };
    }
  }

  async resetPassword(token: string, next: string, confirm: string): Promise<AuthResult> {
    if (!token.trim()) return { ok: false, error: 'Enter the reset token.', field: 'password' };
    if (next.length < 12) return { ok: false, error: 'Use a password with at least 12 characters.', field: 'password' };
    if (next !== confirm) return { ok: false, error: 'Both fields must match.', field: 'password' };

    try {
      await firstValueFrom(
        this.http.post<MessageResponse>(apiUrl('/api/auth/reset-password'), {
          token: token.trim(),
          new_password: next,
          confirm_password: confirm,
        }),
      );
      return { ok: true };
    } catch (err) {
      const parsed = parseApiError(err, 'Could not reset password.');
      return { ok: false, error: parsed.message, field: 'password' };
    }
  }
}
