import { decodeServerMessages } from '../api/decode';
import type { ClientMessage, ServerMessage } from '../api/protocol';

/**
 * idle         – not started
 * connecting   – first connection attempt
 * open         – ready to send
 * reconnecting – lost the connection (or never got one); retrying with backoff
 * closed       – closed on purpose; will not retry
 */
export type ConnStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/**
 * Everything the store needs from "a connection to the game server". The real
 * WebSocket client and the in-browser mock both implement it, so swapping
 * between them is a one-line config change.
 */
export interface Transport {
  readonly status: ConnStatus;
  connect(): void;
  /** Returns false (and sends nothing) when not open — the caller decides whether to queue. */
  send(msg: ClientMessage): boolean;
  close(): void;
  onMessage(cb: (msg: ServerMessage) => void): () => void;
  onStatus(cb: (status: ConnStatus) => void): () => void;
}

export abstract class BaseTransport implements Transport {
  status: ConnStatus = 'idle';
  #messageListeners = new Set<(msg: ServerMessage) => void>();
  #statusListeners = new Set<(status: ConnStatus) => void>();

  abstract connect(): void;
  abstract send(msg: ClientMessage): boolean;
  abstract close(): void;

  onMessage(cb: (msg: ServerMessage) => void): () => void {
    this.#messageListeners.add(cb);
    return () => this.#messageListeners.delete(cb);
  }

  onStatus(cb: (status: ConnStatus) => void): () => void {
    this.#statusListeners.add(cb);
    return () => this.#statusListeners.delete(cb);
  }

  protected setStatus(status: ConnStatus): void {
    if (status === this.status) return;
    this.status = status;
    for (const cb of this.#statusListeners) cb(status);
  }

  /** Decode a raw frame and fan it out. Listener errors never kill the transport. */
  protected receive(raw: unknown): void {
    for (const msg of decodeServerMessages(raw)) {
      for (const cb of this.#messageListeners) {
        try {
          cb(msg);
        } catch (err) {
          console.error('[ws] listener failed', err);
        }
      }
    }
  }
}
