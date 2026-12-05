/**
 * Runtime configuration. Everything that differs between "mock demo", "local
 * backend" and "deployed" lives here so the rest of the app never reads env
 * vars directly.
 */

export type TransportKind = 'ws' | 'mock';

interface LocationLike {
  protocol: string;
  host: string;
  origin: string;
  search: string;
}

function isTransport(v: unknown): v is TransportKind {
  return v === 'ws' || v === 'mock';
}

/** `?transport=` beats `VITE_TRANSPORT`; production falls back to the real socket. */
export function resolveTransport(
  envValue: string | undefined = import.meta.env.VITE_TRANSPORT,
  search: string = typeof location !== 'undefined' ? location.search : '',
): TransportKind {
  const q = new URLSearchParams(search).get('transport');
  if (isTransport(q)) return q;
  if (isTransport(envValue)) return envValue;
  return 'ws';
}

/**
 * Accepts an absolute ws(s):// URL, an http(s):// URL (converted), or a path
 * (resolved against the current origin). Defaults to same-origin `/ws`, which
 * the Vite dev server proxies to the backend.
 */
export function resolveWsUrl(
  raw: string | undefined = import.meta.env.VITE_WS_URL,
  loc: LocationLike = location,
): string {
  const wsProto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  const value = raw?.trim();
  if (!value) return `${wsProto}//${loc.host}/ws`;
  if (/^wss?:\/\//i.test(value)) return value;
  if (/^https?:\/\//i.test(value)) return value.replace(/^http/i, 'ws');
  return `${wsProto}//${loc.host}${value.startsWith('/') ? '' : '/'}${value}`;
}

/** Origin used to build invite links (`/r/ABCD`) and QR codes. */
export function publicOrigin(): string {
  const raw = import.meta.env.VITE_PUBLIC_ORIGIN?.trim();
  return (raw || location.origin).replace(/\/+$/, '');
}

export function inviteUrl(code: string): string {
  return `${publicOrigin()}/r/${code}`;
}
