import { describe, expect, it } from 'vitest';
import { resolveTransport, resolveWsUrl } from './config';

const http = { protocol: 'http:', host: 'localhost:5173', origin: 'http://localhost:5173', search: '' };
const https = { protocol: 'https:', host: 'ddh.app', origin: 'https://ddh.app', search: '' };

describe('resolveWsUrl', () => {
  it('defaults to same-origin /ws with the right scheme', () => {
    expect(resolveWsUrl('', http)).toBe('ws://localhost:5173/ws');
    expect(resolveWsUrl(undefined, https)).toBe('wss://ddh.app/ws');
  });
  it('passes ws URLs through and converts http(s)', () => {
    expect(resolveWsUrl('wss://api.fly.dev/ws', http)).toBe('wss://api.fly.dev/ws');
    expect(resolveWsUrl('https://api.fly.dev/ws', http)).toBe('wss://api.fly.dev/ws');
  });
  it('resolves paths against the current host', () => {
    expect(resolveWsUrl('api/ws', https)).toBe('wss://ddh.app/api/ws');
  });
});

describe('resolveTransport', () => {
  it('query beats env beats default', () => {
    expect(resolveTransport('ws', '?transport=mock')).toBe('mock');
    expect(resolveTransport('mock', '')).toBe('mock');
    expect(resolveTransport(undefined, '')).toBe('ws');
    expect(resolveTransport('bogus', '?transport=nope')).toBe('ws');
  });
});
