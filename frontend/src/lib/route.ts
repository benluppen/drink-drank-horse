/**
 * The app has exactly two URLs: `/` and `/r/ABCD`. Screens are derived from
 * game state, not the URL, so this is deliberately tiny. The static host must
 * serve index.html for `/r/*` (SPA fallback).
 */
import { normalizeCode, isValidCode } from './rules';

const INVITE = /^\/r\/([A-Za-z]{4})\/?$/;

export function inviteCodeFromPath(pathname: string = location.pathname): string | null {
  const m = INVITE.exec(pathname);
  if (!m) return null;
  const code = normalizeCode(m[1]);
  return isValidCode(code) ? code : null;
}

/** Replace (not push) so Back still leaves the app instead of bouncing between screens. */
export function setPath(path: string): void {
  if (location.pathname === path) return;
  try {
    history.replaceState(history.state, '', path + location.search);
  } catch {
    /* ignore */
  }
}
