import { resolveWsUrl, type TransportKind } from '../config';
import type { Transport } from './transport';

export type { Transport, ConnStatus } from './transport';

/** The mock is lazy-loaded so it never ships in the critical path of a real deployment. */
export async function createTransport(kind: TransportKind): Promise<Transport> {
  if (kind === 'mock') {
    const { MockTransport } = await import('./mock/mockTransport');
    return new MockTransport();
  }
  const { WebSocketTransport } = await import('./socket');
  return new WebSocketTransport(resolveWsUrl());
}
