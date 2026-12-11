export function readJson<T>(key: string, fallback: T, session = false): T {
  try {
    const raw = (session ? sessionStorage : localStorage).getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown, session = false): void {
  try {
    (session ? sessionStorage : localStorage).setItem(key, JSON.stringify(value));
  } catch { /* quota or privacy mode */ }
}

export function removeKey(key: string): void {
  try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch { /* ignore */ }
}
