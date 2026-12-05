/**
 * The single source of UI state. It owns the transport, keeps the latest
 * server snapshot in `$state`, turns events into feedback (dice, toasts,
 * haptics), and exposes intent methods for the screens.
 *
 * Contract with the server (docs/SPEC.md §4):
 *  - Snapshots are authoritative and replace local state wholesale.
 *  - Events are only used for animation/feedback, never for game state.
 *  - Every (re)connect with a saved token sends `resume` and waits for a snapshot.
 */
import {
  errorText,
  type Dice,
  type GameEvent,
  type Room,
  type ServerMessage,
  type SessionMessage,
  type ClientMessage,
} from '../api/protocol';
import { buzz, DRINK_BUZZ, TURN_BUZZ } from '../lib/haptics';
import { inviteCodeFromPath, setPath } from '../lib/route';
import { cleanName, isValidCode, normalizeCode, TURN_MS } from '../lib/rules';
import { createTransport, type ConnStatus, type Transport } from '../ws';
import { config } from './runtime';
import { clearSession, loadSession, saveName, saveSession, touchSession } from './session';
import { toasts } from './toasts.svelte';

/** "1 sip", "3 sips". */
const sipsText = (n: number) => `${n} ${n === 1 ? 'sip' : 'sips'}`;

export type Screen = 'boot' | 'home' | 'lobby' | 'game' | 'results';
export type Busy = null | 'create' | 'join' | 'resume' | 'start' | 'roll' | 'rematch';

const BUSY_TIMEOUT_MS = 10_000;
const ROLL_TIMEOUT_MS = 6_000;
/** Errors that mean "that action was refused", not "your session is gone". */
const ACTION_ERRORS = new Set([
  'not_your_turn',
  'not_host',
  'bad_phase',
  'not_enough_players',
  'rate_limited',
]);

class GameStore {
  readonly transportKind = config.transport;

  status = $state<ConnStatus>('idle');
  room = $state<Room | null>(null);
  youId = $state<string | null>(null);
  busy = $state<Busy>(null);
  formError = $state<string | null>(null);
  /** From an `/r/ABCD` link; drives the join prompt on Home. */
  inviteCode = $state<string | null>(null);

  /** Animation cues. `seq` changes on every new occurrence. */
  lastRoll = $state<{ dice: Dice; sum: number; playerId: string | null; seq: number } | null>(null);
  lastMoved = $state<{ horse: number; seq: number } | null>(null);
  caption = $state('');
  turnDeadline = $state<number | null>(null);

  game = $derived(this.room?.game ?? null);
  you = $derived(this.room?.players.find((p) => p.id === this.youId) ?? null);
  isHost = $derived(this.you?.is_host ?? false);
  inPlay = $derived(this.room?.phase === 'scratch' || this.room?.phase === 'race');
  currentPlayer = $derived(
    this.inPlay && this.game
      ? (this.room?.players.find((p) => p.seat === this.game?.turn_seat) ?? null)
      : null,
  );
  isMyTurn = $derived(!!this.you && this.currentPlayer?.id === this.you.id);
  host = $derived(this.room?.players.find((p) => p.is_host) ?? null);

  screen = $derived.by((): Screen => {
    if (this.room) {
      switch (this.room.phase) {
        case 'lobby':
          return 'lobby';
        case 'finished':
          return 'results';
        default:
          return 'game';
      }
    }
    return this.busy === 'resume' ? 'boot' : 'home';
  });

  #transport: Transport | null = null;
  #started = false;
  #queued: SessionMessage | null = null;
  #resumeAllowed = true;
  #resuming = false;
  #busyTimer: ReturnType<typeof setTimeout> | null = null;
  #names = new Map<string, string>();
  #seq = 0;
  #turnEpoch = 0;
  #turnKey = '';
  #rollKey = '';
  #lastBuzz = 0;
  #penaltyBatch: Array<{ id: string | null; sips: number }> = [];
  #penaltyTimer: ReturnType<typeof setTimeout> | null = null;

  // -- lifecycle ------------------------------------------------------------

  async init(): Promise<void> {
    if (this.#started) return;
    this.#started = true;

    this.inviteCode = inviteCodeFromPath();
    const session = loadSession();
    if (session && this.inviteCode && this.inviteCode !== session.code) {
      // Opened an invite to a different room: offer that one instead of resuming.
      this.#resumeAllowed = false;
    } else if (session) {
      this.youId = session.playerId;
      this.inviteCode = null;
      this.#setBusy('resume');
    }

    try {
      const t = await createTransport(config.transport);
      this.#transport = t;
      t.onStatus((s) => this.#onStatus(s));
      t.onMessage((m) => this.#onMessage(m));
      t.connect();
    } catch (err) {
      console.error('[store] failed to start transport', err);
      this.status = 'closed';
      this.#setBusy(null);
      toasts.push("Couldn't load the game. Check your connection and reload.", 'warn', 6000);
    }
  }

  // -- intents --------------------------------------------------------------

  createRoom(rawName: string): void {
    const name = cleanName(rawName);
    if (!name) {
      this.formError = 'Enter your name first.';
      return;
    }
    saveName(name);
    this.#sendSession({ type: 'create_room', name }, 'create');
  }

  joinRoom(rawCode: string, rawName: string): void {
    const name = cleanName(rawName);
    const code = normalizeCode(rawCode);
    if (!name) {
      this.formError = 'Enter your name first.';
      return;
    }
    if (!isValidCode(code)) {
      this.formError = 'Room codes are 4 letters.';
      return;
    }
    saveName(name);
    this.#sendSession({ type: 'join_room', code, name }, 'join');
  }

  startGame(): void {
    if (this.#act({ type: 'start_game' })) this.#setBusy('start');
  }

  roll(): void {
    if (!this.isMyTurn || this.busy === 'roll') return;
    this.#rollKey = this.#currentRollKey();
    if (this.#act({ type: 'roll' })) this.#setBusy('roll', ROLL_TIMEOUT_MS);
  }

  rematch(): void {
    if (this.#act({ type: 'rematch' })) this.#setBusy('rematch');
  }

  kick(playerId: string): void {
    this.#act({ type: 'kick', player_id: playerId });
  }

  leave(): void {
    this.#transport?.send({ type: 'leave' });
    this.#leaveLocal(null);
  }

  /** Back to Home from an invite prompt without joining. */
  dismissInvite(): void {
    this.inviteCode = null;
    this.formError = null;
    setPath('/');
  }

  clearFormError(): void {
    this.formError = null;
  }

  nameOf(id: string | null | undefined): string {
    if (!id) return 'Someone';
    return this.room?.players.find((p) => p.id === id)?.name ?? this.#names.get(id) ?? 'Someone';
  }

  // -- transport ------------------------------------------------------------

  #onStatus(s: ConnStatus): void {
    this.status = s;
    if (s !== 'open' || !this.#transport) return;

    if (this.#queued) {
      const q = this.#queued;
      this.#queued = null;
      this.#transport.send(q);
      return;
    }
    const session = loadSession();
    if (session && this.#resumeAllowed) {
      this.#resuming = true;
      this.#transport.send({ type: 'resume', token: session.token });
    } else if (this.busy === 'resume') {
      this.#setBusy(null);
    }
  }

  #onMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'joined':
        saveSession({ token: msg.token, code: msg.code, playerId: msg.player_id });
        this.#resumeAllowed = true;
        this.youId = msg.player_id;
        this.inviteCode = null;
        this.formError = null;
        if (msg.code) setPath(`/r/${msg.code}`);
        break;
      case 'snapshot':
        this.#applySnapshot(msg.room, msg.you_id);
        break;
      case 'event':
        this.#applyEvent(msg.event);
        break;
      case 'error':
        this.#applyError(msg.code, msg.message);
        break;
    }
  }

  #applySnapshot(room: Room, youId: string | null): void {
    this.#resuming = false;
    if (youId) this.youId = youId;
    const prevRoom = this.room;
    const prevYou = this.you;
    const me = room.players.find((p) => p.id === this.youId);
    if (!me) {
      // We're not in this room any more (kicked, or a stale session).
      this.#leaveLocal(prevRoom ? 'You were removed from the room.' : null);
      return;
    }
    for (const p of room.players) this.#names.set(p.id, p.name);

    this.room = room;
    if (this.busy === 'roll') {
      if (this.#currentRollKey() !== this.#rollKey || !this.isMyTurn) this.#setBusy(null);
    } else if (this.busy) {
      this.#setBusy(null);
    }
    // New game (rematch) or back in the lobby: wipe the previous game's dice.
    if (
      prevRoom &&
      room.phase !== prevRoom.phase &&
      (room.phase === 'lobby' || prevRoom.phase === 'finished')
    ) {
      this.lastRoll = null;
      this.caption = '';
    }

    this.#updateTurnClock(room);
    if (prevYou && me.sips_drunk > prevYou.sips_drunk) this.#buzz(DRINK_BUZZ);
    touchSession();
    setPath(`/r/${room.code}`);
  }

  #currentRollKey(): string {
    return `${this.room?.phase}|${this.game?.turn_seat}|${this.#turnEpoch}`;
  }

  /** Prefer the server's deadline; otherwise start a 60s clock when the turn changes. */
  #updateTurnClock(room: Room): void {
    const g = room.game;
    if (!g || !(room.phase === 'scratch' || room.phase === 'race')) {
      this.turnDeadline = null;
      this.#turnKey = '';
      return;
    }
    const key = `${g.turn_seat}|${this.#turnEpoch}`;
    const changed = key !== this.#turnKey;
    this.#turnKey = key;
    if (g.turn_deadline) this.turnDeadline = g.turn_deadline;
    else if (changed || this.turnDeadline === null) this.turnDeadline = Date.now() + TURN_MS;
    if (changed && this.isMyTurn) this.#buzz(TURN_BUZZ);
  }

  #applyEvent(e: GameEvent): void {
    switch (e.kind) {
      case 'rolled':
        this.#turnEpoch++;
        this.lastRoll = { dice: e.dice, sum: e.sum, playerId: e.player_id, seq: ++this.#seq };
        this.caption = `${this.#who(e.player_id)} rolled ${e.sum}`;
        break;
      case 'scratched':
        this.caption += ` · ${e.horse} scratched`;
        toasts.push(`Horse ${e.horse} scratched — ${sipsText(e.penalty)} per card`, 'warn');
        break;
      case 'moved':
        this.lastMoved = { horse: e.horse, seq: ++this.#seq };
        this.caption += ` · ${e.horse} moves`;
        break;
      case 'penalty':
        if (
          e.player_id &&
          e.player_id === this.lastRoll?.playerId &&
          e.reason !== 'scratched_cards'
        ) {
          this.caption += ` · ${e.player_id === this.youId ? 'you drink' : 'drinks'} ${e.sips}`;
        }
        this.#queuePenalty(e.player_id, e.sips);
        break;
      case 'won':
        this.caption = `Horse ${e.horse} wins!`;
        toasts.push(`Horse ${e.horse} wins!`, 'good', 4000);
        break;
      case 'payout': {
        const mine = e.shares.find((s) => s.player_id === this.youId);
        if (mine && mine.sips > 0) toasts.push(`You hand out ${sipsText(mine.sips)}`, 'good', 5000);
        break;
      }
      case 'player_joined':
        if (e.player_id !== this.youId) {
          if (e.player_id && e.name) this.#names.set(e.player_id, e.name);
          toasts.push(`${e.name ?? this.nameOf(e.player_id)} joined`, 'info');
        }
        break;
      case 'player_left':
        if (e.player_id !== this.youId)
          toasts.push(`${e.name ?? this.nameOf(e.player_id)} left`, 'info');
        break;
      case 'turn_skipped':
        this.#turnEpoch++;
        if (e.player_id === this.youId) toasts.push('Too slow! Your turn was skipped.', 'warn');
        else
          toasts.push(
            `${this.nameOf(e.player_id)} ${e.reason === 'disconnected' ? 'is offline — skipped' : 'was skipped'}`,
            'info',
          );
        break;
      case 'unknown':
        break;
    }
  }

  #queuePenalty(id: string | null, sips: number): void {
    if (sips <= 0) return;
    if (id && id === this.youId) {
      toasts.push(`You drink ${sipsText(sips)}`, 'you', 4000);
      this.#buzz(DRINK_BUZZ);
      return;
    }
    // Scratches hit several players at once — fold them into one toast.
    this.#penaltyBatch.push({ id, sips });
    if (this.#penaltyTimer) return;
    this.#penaltyTimer = setTimeout(() => {
      const batch = this.#penaltyBatch;
      this.#penaltyBatch = [];
      this.#penaltyTimer = null;
      if (batch.length === 1) {
        toasts.push(`${this.nameOf(batch[0].id)} drinks ${sipsText(batch[0].sips)}`, 'drink');
      } else if (batch.length > 1) {
        toasts.push(
          `Drinks: ${batch.map((b) => `${this.nameOf(b.id)} ${b.sips}`).join(' · ')}`,
          'drink',
          4200,
        );
      }
    }, 80);
  }

  #applyError(code: string, message: string): void {
    const text = errorText(code, message);

    if ((this.#resuming || this.busy === 'resume') && !ACTION_ERRORS.has(code)) {
      // The saved session is no good (room expired, token unknown…).
      this.#resuming = false;
      this.#leaveLocal(this.room ? 'Your game has ended.' : null);
      return;
    }
    if (this.busy === 'create' || this.busy === 'join') {
      this.formError = text;
      this.#setBusy(null);
      return;
    }
    if (this.busy) this.#setBusy(null);
    toasts.push(text, 'warn');
  }

  // -- helpers --------------------------------------------------------------

  #sendSession(msg: SessionMessage, busy: Busy): void {
    this.formError = null;
    this.#setBusy(busy);
    if (!this.#transport?.send(msg)) this.#queued = msg; // flushed on next `open`
  }

  #act(msg: ClientMessage): boolean {
    if (this.#transport?.send(msg)) return true;
    toasts.push(errorText('not_connected'), 'warn');
    return false;
  }

  #setBusy(busy: Busy, timeoutMs = BUSY_TIMEOUT_MS): void {
    if (this.#busyTimer) clearTimeout(this.#busyTimer);
    this.#busyTimer = null;
    this.busy = busy;
    if (!busy) return;
    this.#busyTimer = setTimeout(() => {
      if (this.busy !== busy) return;
      this.busy = null;
      if (busy === 'create' || busy === 'join') {
        this.#queued = null;
        this.formError = "The server didn't answer. Check your connection and try again.";
      }
    }, timeoutMs);
  }

  #leaveLocal(reason: string | null): void {
    clearSession();
    this.room = null;
    this.youId = null;
    this.lastRoll = null;
    this.lastMoved = null;
    this.caption = '';
    this.turnDeadline = null;
    this.#turnKey = '';
    this.#setBusy(null);
    setPath(this.inviteCode ? `/r/${this.inviteCode}` : '/');
    if (reason) toasts.push(reason, 'warn', 4500);
  }

  #who(id: string | null): string {
    return id && id === this.youId ? 'You' : this.nameOf(id);
  }

  #buzz(pattern: number | number[]): void {
    const now = Date.now();
    if (now - this.#lastBuzz < 700) return;
    this.#lastBuzz = now;
    buzz(pattern);
  }
}

export const game = new GameStore();
