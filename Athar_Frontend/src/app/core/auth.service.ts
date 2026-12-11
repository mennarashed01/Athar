import { Injectable, computed, signal } from '@angular/core';
import { Account, AccountType } from './models';
import { readJson, removeKey, writeJson } from './storage';

const ACCOUNTS = 'athar.accounts';
const SESSION = 'athar.session';

async function sha256(text: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return 'x' + (h >>> 0).toString(16);
}

const randomSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');

export type AuthResult = { ok: true } | { ok: false; error: string; field?: 'email' | 'password' | 'name' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private accounts = signal<Account[]>(readJson<Account[]>(ACCOUNTS, []));
  private sessionId = signal<string | null>(
    readJson<string | null>(SESSION, null) ?? readJson<string | null>(SESSION, null, true),
  );

  readonly user = computed(() => this.accounts().find(a => a.id === this.sessionId()) ?? null);
  readonly loggedIn = computed(() => !!this.user());
  readonly firstName = computed(() => (this.user()?.name ?? '').trim().split(/\s+/)[0] ?? '');
  readonly initial = computed(() => (this.user()?.name ?? '?').trim().charAt(0).toUpperCase());

  private persist(list: Account[]) {
    this.accounts.set(list);
    writeJson(ACCOUNTS, list);
  }

  static validEmail(v: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  }

  emailExists(email: string) {
    return this.accounts().some(a => a.email.toLowerCase() === email.trim().toLowerCase());
  }

  async signup(p: { name: string; email: string; password: string; accountType: AccountType }): Promise<AuthResult> {
    if (!p.name.trim()) return { ok: false, error: 'Enter your full name.', field: 'name' };
    if (!AuthService.validEmail(p.email)) return { ok: false, error: 'Enter a valid email address, like name@example.com.', field: 'email' };
    if (p.password.length < 8) return { ok: false, error: 'Use at least 8 characters for your password.', field: 'password' };
    if (this.emailExists(p.email)) return { ok: false, error: 'An account with this email already exists. Log in instead.', field: 'email' };
    const salt = randomSalt();
    const acc: Account = {
      id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: p.name.trim(),
      email: p.email.trim().toLowerCase(),
      accountType: p.accountType,
      role: p.accountType,
      workspace: 'My workspace',
      about: '',
      salt,
      passHash: await sha256(salt + p.password),
      createdAt: new Date().toISOString(),
    };
    this.persist([...this.accounts(), acc]);
    this.startSession(acc.id, true);
    return { ok: true };
  }

  async login(email: string, password: string, remember: boolean, accountType: AccountType): Promise<AuthResult> {
    const acc = this.accounts().find(a => a.email === email.trim().toLowerCase());
    if (!acc) return { ok: false, error: 'bad' };
    const hash = await sha256(acc.salt + password);
    if (hash !== acc.passHash) return { ok: false, error: 'bad' };
    if (acc.accountType !== accountType) this.persist(this.accounts().map(a => (a.id === acc.id ? { ...a, accountType } : a)));
    this.startSession(acc.id, remember);
    return { ok: true };
  }

  private startSession(id: string, remember: boolean) {
    removeKey(SESSION);
    if (remember) writeJson(SESSION, id);
    else writeJson(SESSION, id, true);
    this.sessionId.set(id);
  }

  logout() {
    removeKey(SESSION);
    this.sessionId.set(null);
  }

  updateProfile(patch: Partial<Pick<Account, 'name' | 'email' | 'role' | 'workspace' | 'about'>>): AuthResult {
    const u = this.user();
    if (!u) return { ok: false, error: 'Not signed in.' };
    if (patch.name !== undefined && !patch.name.trim()) return { ok: false, error: 'Full name is required.', field: 'name' };
    if (patch.email !== undefined) {
      if (!AuthService.validEmail(patch.email)) return { ok: false, error: 'Use a valid email, such as name@example.com.', field: 'email' };
      const taken = this.accounts().some(a => a.id !== u.id && a.email === patch.email!.trim().toLowerCase());
      if (taken) return { ok: false, error: 'Another account already uses this email.', field: 'email' };
    }
    const clean = { ...patch };
    if (clean.name !== undefined) clean.name = clean.name.trim();
    if (clean.email !== undefined) clean.email = clean.email.trim().toLowerCase();
    this.persist(this.accounts().map(a => (a.id === u.id ? { ...a, ...clean } : a)));
    return { ok: true };
  }

  async changePassword(current: string, next: string, confirm: string): Promise<AuthResult> {
    const u = this.user();
    if (!u) return { ok: false, error: 'Not signed in.' };
    if ((await sha256(u.salt + current)) !== u.passHash) return { ok: false, error: 'Your current password is not correct.', field: 'password' };
    if (next.length < 8) return { ok: false, error: 'Use a password with at least 8 characters.', field: 'password' };
    if (next !== confirm) return { ok: false, error: 'The new password and confirmation must match.', field: 'password' };
    await this.setPassword(u.id, next);
    return { ok: true };
  }

  async resetPassword(email: string, next: string, confirm: string): Promise<AuthResult> {
    if (next.length < 8) return { ok: false, error: 'Use a password with at least 8 characters.', field: 'password' };
    if (next !== confirm) return { ok: false, error: 'Both fields must match.', field: 'password' };
    const acc = this.accounts().find(a => a.email === email.trim().toLowerCase());
    if (acc) await this.setPassword(acc.id, next);
    return { ok: true };
  }

  private async setPassword(id: string, pw: string) {
    const salt = randomSalt();
    const passHash = await sha256(salt + pw);
    this.persist(this.accounts().map(a => (a.id === id ? { ...a, salt, passHash } : a)));
  }
}
