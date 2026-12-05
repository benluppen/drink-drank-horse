/**
 * An in-browser stand-in for the FastAPI server. It speaks the same protocol
 * (raw JSON frames, decoded by the same decoder the real socket uses), adds
 * bot players who take their turns, and enforces the 60s turn timer.
 *
 * Handy room codes when joining in mock mode:
 *   FULL → room_full error      GONE → room_not_found error
 *   LATE → a race already in progress (exercises the mid-game join)
 *   anything else → a lobby with a bot host who starts after a few seconds
 */
import type { ClientMessage, GameEvent } from '../../api/protocol';
import { TURN_MS } from '../../lib/rules';
import { BaseTransport } from '../transport';
import * as E from './engine';

const BOT_NAMES = [
  'Neigh-omi',
  'Hay-den',
  'Colt Cobain',
  'Mare-y Kate',
  'Pony Soprano',
  'Trotsky',
  'Saddle Sam',
  'Bridle Bea',
  'Gallop Gabby',
  'Stirrup Steve',
];
const STORAGE_KEY = 'ddh.mock.v1';

interface Persisted {
  room: E.EngineRoom | null;
  youId: string | null;
  tokens: Record<string, string>;
}

const rng: E.Rng = Math.random;
const latency = () => 40 + Math.random() * 110;
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`;
const randomCode = () =>
  Array.from({ length: 4 }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join('');

export class MockTransport extends BaseTransport {
  #room: E.EngineRoom | null = null;
  #youId: string | null = null;
  #tokens: Record<string, string> = {};
  #timers = new Set<ReturnType<typeof setTimeout>>();
  #actionTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super();
    this.#restore();
  }

  connect(): void {
    this.setStatus('connecting');
    this.#later(() => this.setStatus('open'), 200);
  }

  close(): void {
    for (const t of this.#timers) clearTimeout(t);
    this.#timers.clear();
    this.setStatus('closed');
  }

  send(msg: ClientMessage): boolean {
    if (this.status !== 'open') return false;
    this.#later(() => this.#handle(msg), latency());
    return true;
  }

  // -- protocol -------------------------------------------------------------

  #handle(msg: ClientMessage): void {
    try {
      switch (msg.type) {
        case 'create_room':
          return this.#createRoom(msg.name);
        case 'join_room':
          return this.#joinRoom(msg.code, msg.name);
        case 'resume':
          return this.#resume(msg.token);
        case 'start_game':
          this.#requireHost();
          return this.#broadcast(E.startGame(this.#mustRoom(), rng));
        case 'roll':
          return this.#broadcast(E.applyRoll(this.#mustRoom(), this.#youId!, E.rollDice(rng)));
        case 'rematch': {
          this.#requireHost();
          const room = this.#mustRoom();
          if (room.phase !== 'finished') throw new E.EngineError('bad_phase');
          return this.#broadcast(E.startGame(room, rng));
        }
        case 'kick':
          this.#requireHost();
          return this.#broadcast(E.removePlayer(this.#mustRoom(), msg.player_id));
        case 'leave': {
          const room = this.#room;
          if (room && this.#youId) E.removePlayer(room, this.#youId);
          this.#reset();
          return;
        }
      }
    } catch (err) {
      if (err instanceof E.EngineError) this.#raw({ type: 'error', code: err.code, message: err.message });
      else throw err;
    }
  }

  #createRoom(name: string): void {
    const room = E.newRoom(randomCode());
    this.#room = room;
    this.#join(room, name);
    // A few friends wander in.
    const names = this.#pickBotNames(3);
    names.forEach((n, i) =>
      this.#later(() => {
        if (this.#room !== room || room.phase !== 'lobby') return;
        this.#broadcast(E.addPlayer(room, uid('bot'), n, rng));
      }, 900 * (i + 1)),
    );
  }

  #joinRoom(rawCode: string, name: string): void {
    const code = rawCode.toUpperCase();
    if (code === 'FULL') throw new E.EngineError('room_full', 'That room is full.');
    if (code === 'GONE') throw new E.EngineError('room_not_found', 'No such room.');
    if (this.#room?.code === code) {
      this.#join(this.#room, name);
      return;
    }
    const room = E.newRoom(code);
    for (const n of this.#pickBotNames(3)) E.addPlayer(room, uid('bot'), n, rng);
    if (code === 'LATE') {
      E.startGame(room, rng);
      // Fast-forward a few rolls so there's something on the board.
      for (let i = 0; i < 14 && room.phase !== 'finished'; i++) {
        E.applyRoll(room, E.currentPlayer(room)!.id, E.rollDice(rng));
      }
      if (room.phase === 'finished') E.startGame(room, rng);
    }
    this.#room = room;
    this.#join(room, name);
  }

  #join(room: E.EngineRoom, name: string): void {
    const id = uid('p');
    const token = uid('tok');
    const events = E.addPlayer(room, id, name, rng);
    this.#youId = id;
    this.#tokens[token] = id;
    this.#raw({ type: 'joined', code: room.code, player_id: id, token });
    this.#broadcast(events);
  }

  #resume(token: string): void {
    const id = this.#tokens[token];
    const room = this.#room;
    if (!id || !room || !room.players.some((p) => p.id === id)) {
      throw new E.EngineError('invalid_token', 'Session not found.');
    }
    this.#youId = id;
    this.#broadcast(E.setConnected(room, id, true));
  }

  // -- plumbing -------------------------------------------------------------

  #mustRoom(): E.EngineRoom {
    if (!this.#room || !this.#youId) throw new E.EngineError('room_not_found');
    return this.#room;
  }

  #requireHost(): void {
    const me = this.#mustRoom().players.find((p) => p.id === this.#youId);
    if (!me?.is_host) throw new E.EngineError('not_host', 'Only the host can do that.');
  }

  #pickBotNames(n: number): string[] {
    const taken = new Set(this.#room?.players.map((p) => p.name));
    return E.shuffle(
      BOT_NAMES.filter((b) => !taken.has(b)),
      rng,
    ).slice(0, n);
  }

  /** Send events, then a fresh snapshot — exactly like the real server. */
  #broadcast(events: GameEvent[]): void {
    const room = this.#room;
    if (!room) return;
    const g = room.game;
    if (g && (room.phase === 'scratch' || room.phase === 'race') && g.turn_deadline === null) {
      g.turn_deadline = Date.now() + TURN_MS;
    }
    for (const e of events) this.#raw({ type: 'event', ...e });
    this.#raw({ type: 'snapshot', room: this.#wireRoom(room), you: this.#youId });
    this.#persist();
    this.#scheduleNext();
  }

  /** What the server would send this player: other players' hands hidden. */
  #wireRoom(room: E.EngineRoom) {
    return {
      ...room,
      players: room.players.map((p) => ({
        ...p,
        hand: p.id === this.#youId ? [...p.hand] : null,
        hand_count: p.hand.length,
      })),
    };
  }

  /** Bots roll, a bot host starts / rematches, and the 60s timer skips you. */
  #scheduleNext(): void {
    if (this.#actionTimer) clearTimeout(this.#actionTimer);
    this.#actionTimer = null;
    const room = this.#room;
    if (!room) return;
    const host = room.players.find((p) => p.is_host);
    const botHost = host && host.id !== this.#youId;

    const after = (ms: number, fn: () => void) => {
      this.#actionTimer = this.#later(() => {
        if (this.#room !== room) return;
        try {
          fn();
        } catch (err) {
          if (!(err instanceof E.EngineError)) throw err;
        }
      }, ms);
    };

    if (room.phase === 'lobby' && botHost && room.players.length >= 2) {
      after(6000, () => this.#broadcast(E.startGame(room, rng)));
    } else if (room.phase === 'finished' && botHost) {
      after(15000, () => this.#broadcast(E.startGame(room, rng)));
    } else if (room.phase === 'scratch' || room.phase === 'race') {
      const cur = E.currentPlayer(room);
      if (!cur) return;
      if (cur.id !== this.#youId) {
        after(1100 + Math.random() * 1100, () => this.#broadcast(E.applyRoll(room, cur.id, E.rollDice(rng))));
      } else {
        const wait = Math.max(0, (room.game?.turn_deadline ?? Date.now() + TURN_MS) - Date.now());
        after(wait, () => this.#broadcast(E.skipTurn(room, 'timeout')));
      }
    }
  }

  #raw(frame: unknown): void {
    const text = JSON.stringify(frame); // round-trip through JSON like a real socket
    this.#later(() => this.receive(text), 0);
  }

  #later(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const t = setTimeout(() => {
      this.#timers.delete(t);
      fn();
    }, ms);
    this.#timers.add(t);
    return t;
  }

  #reset(): void {
    if (this.#actionTimer) clearTimeout(this.#actionTimer);
    this.#room = null;
    this.#youId = null;
    this.#tokens = {};
    this.#persist();
  }

  #persist(): void {
    try {
      const data: Persisted = { room: this.#room, youId: this.#youId, tokens: this.#tokens };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage unavailable: the mock just won't survive a reload */
    }
  }

  #restore(): void {
    try {
      const data = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Persisted | null;
      if (data && typeof data === 'object') {
        this.#room = data.room;
        this.#youId = data.youId;
        this.#tokens = data.tokens ?? {};
        if (this.#room?.game) this.#room.game.turn_deadline = null;
      }
    } catch {
      /* ignore */
    }
  }
}
