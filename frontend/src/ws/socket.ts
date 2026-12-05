import type { ClientMessage } from '../api/protocol';
import { BaseTransport } from './transport';

export interface SocketOptions {
  /** First retry delay; doubles each attempt (with jitter) up to maxDelayMs. */
  baseDelayMs: number;
  maxDelayMs: number;
  /** Give up on a hanging handshake after this long and retry. */
  connectTimeoutMs: number;
  /**
   * When the tab comes back to the foreground, a socket that hasn't received
   * anything for this long is treated as dead (mobile OSes silently kill
   * background sockets) and replaced. Reconnecting is cheap: `resume` returns
   * a fresh snapshot.
   */
  staleAfterMs: number;
}

const DEFAULTS: SocketOptions = {
  baseDelayMs: 500,
  maxDelayMs: 15_000,
  connectTimeoutMs: 8_000,
  staleAfterMs: 30_000,
};

/**
 * WebSocket transport with automatic reconnect (exponential backoff + jitter),
 * immediate retry when the network or tab comes back, and handshake timeouts.
 * It knows nothing about the game: re-authentication (`resume`) is the store's
 * job, triggered by the `open` status.
 */
export class WebSocketTransport extends BaseTransport {
  readonly url: string;
  #opts: SocketOptions;
  #ws: WebSocket | null = null;
  #attempt = 0;
  #retryTimer: ReturnType<typeof setTimeout> | null = null;
  #stopped = true;
  #lastRx = 0;

  constructor(url: string, opts: Partial<SocketOptions> = {}) {
    super();
    this.url = url;
    this.#opts = { ...DEFAULTS, ...opts };
  }

  connect(): void {
    if (!this.#stopped) return;
    this.#stopped = false;
    window.addEventListener('online', this.#wake);
    document.addEventListener('visibilitychange', this.#onVisibility);
    this.#open();
  }

  send(msg: ClientMessage): boolean {
    const ws = this.#ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  close(): void {
    this.#stopped = true;
    this.#clearRetry();
    window.removeEventListener('online', this.#wake);
    document.removeEventListener('visibilitychange', this.#onVisibility);
    const ws = this.#ws;
    this.#ws = null;
    ws?.close(1000, 'client closed');
    this.setStatus('closed');
  }

  #open(): void {
    this.#clearRetry();
    if (this.#stopped) return;
    const existing = this.#ws;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) return;

    this.setStatus(this.#attempt === 0 && this.status !== 'reconnecting' ? 'connecting' : 'reconnecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      console.warn('[ws] could not create socket', err);
      this.#scheduleRetry();
      return;
    }
    this.#ws = ws;

    const handshakeTimer = setTimeout(() => {
      if (ws.readyState === WebSocket.CONNECTING) ws.close();
    }, this.#opts.connectTimeoutMs);

    ws.onopen = () => {
      clearTimeout(handshakeTimer);
      if (this.#ws !== ws) return;
      this.#attempt = 0;
      this.#lastRx = Date.now();
      this.setStatus('open');
    };
    ws.onmessage = (e: MessageEvent) => {
      if (this.#ws !== ws) return;
      this.#lastRx = Date.now();
      if (typeof e.data === 'string') this.receive(e.data);
    };
    ws.onerror = () => {
      /* onclose always follows; handled there */
    };
    ws.onclose = () => {
      clearTimeout(handshakeTimer);
      if (this.#ws !== ws) return; // a socket we already replaced
      this.#ws = null;
      if (this.#stopped) this.setStatus('closed');
      else this.#scheduleRetry();
    };
  }

  #scheduleRetry(): void {
    if (this.#stopped) return;
    this.#clearRetry();
    this.#attempt += 1;
    const ceiling = Math.min(this.#opts.maxDelayMs, this.#opts.baseDelayMs * 2 ** (this.#attempt - 1));
    const delay = ceiling / 2 + Math.random() * (ceiling / 2);
    this.setStatus('reconnecting');
    this.#retryTimer = setTimeout(() => this.#open(), delay);
  }

  #clearRetry(): void {
    if (this.#retryTimer !== null) clearTimeout(this.#retryTimer);
    this.#retryTimer = null;
  }

  /** Network/tab came back: skip the backoff wait, and replace a socket that went quiet. */
  #wake = (): void => {
    if (this.#stopped) return;
    const ws = this.#ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (Date.now() - this.#lastRx > this.#opts.staleAfterMs) {
        this.#ws = null;
        ws.close(4000, 'stale');
        this.#attempt = 0;
        this.setStatus('reconnecting');
        this.#open();
      }
      return;
    }
    if (ws && ws.readyState === WebSocket.CONNECTING) return;
    this.#open();
  };

  #onVisibility = (): void => {
    if (document.visibilityState === 'visible') this.#wake();
  };
}
