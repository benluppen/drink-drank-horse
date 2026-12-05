/**
 * Durable bits that survive reloads: the reconnect token (per transport, so a
 * mock token is never sent to the real server) and the last-used name.
 * Every storage access is guarded — private mode or blocked storage just
 * means no auto-resume.
 */
import { config } from './runtime';

export interface Session {
  token: string;
  code: string;
  playerId: string;
  savedAt: number;
}

const SESSION_KEY = () => `ddh.session.${config.transport}.v1`;
const NAME_KEY = 'ddh.name';
/** Rooms expire after 2h idle server-side; don't bother resuming older sessions. */
const MAX_AGE_MS = 3 * 60 * 60 * 1000;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

export function loadSession(): Session | null {
  try {
    const s = JSON.parse(read(SESSION_KEY()) ?? 'null');
    if (
      s &&
      typeof s.token === 'string' &&
      typeof s.code === 'string' &&
      typeof s.playerId === 'string' &&
      typeof s.savedAt === 'number' &&
      Date.now() - s.savedAt < MAX_AGE_MS
    ) {
      return s;
    }
  } catch {
    /* fall through */
  }
  return null;
}

export function saveSession(s: Omit<Session, 'savedAt'>): void {
  write(SESSION_KEY(), JSON.stringify({ ...s, savedAt: Date.now() }));
}

/** Keep the session fresh while we're actively playing. */
export function touchSession(): void {
  const s = loadSession();
  if (s) saveSession(s);
}

export function clearSession(): void {
  write(SESSION_KEY(), null);
}

export function loadName(): string {
  return read(NAME_KEY) ?? '';
}

export function saveName(name: string): void {
  write(NAME_KEY, name);
}
