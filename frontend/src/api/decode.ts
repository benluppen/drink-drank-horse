/**
 * Tolerant decoder for server frames.
 *
 * Design rules (so the frontend survives backend drift):
 *  - Never throw. Bad frames are dropped with a console warning.
 *  - Unknown fields are ignored; missing optional fields get safe defaults.
 *  - Accept the obvious alternative spellings a Pydantic model might produce
 *    (e.g. `dict[int, int]` keys arriving as strings, tuples as arrays or
 *    objects, timestamps as ISO strings or epoch seconds).
 *  - Accept either a single message, an array of messages, or `{type:"batch"}`.
 */
import type { Dice, Game, GameEvent, Phase, Player, Room, ServerMessage } from './protocol';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = num(v, NaN);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return fallback;
}

function strOrNull(v: unknown): string | null {
  const s = str(v);
  return s === '' ? null : s;
}

function bool(v: unknown, fallback = false): boolean {
  if (typeof v === 'boolean') return v;
  if (v === 1 || v === 'true') return true;
  if (v === 0 || v === 'false') return false;
  return fallback;
}

function numArray(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => num(x, NaN)).filter(Number.isFinite);
}

/** A player reference may be an id string, a number, or an embedded player object. */
function playerRef(...candidates: unknown[]): string | null {
  for (const c of candidates) {
    if (isObj(c)) {
      const id = strOrNull(c.id ?? c.player_id);
      if (id) return id;
    } else {
      const id = strOrNull(c);
      if (id) return id;
    }
  }
  return null;
}

/** Epoch ms from epoch ms, epoch seconds, or an ISO string. */
export function decodeTimestamp(v: unknown): number | null {
  if (typeof v === 'string' && v.trim() !== '' && Number.isNaN(Number(v))) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  const n = numOrNull(v);
  if (n === null) return null;
  return n < 1e11 ? Math.round(n * 1000) : n; // < year 5138 in seconds → treat as seconds
}

export function decodeDice(v: unknown): Dice | null {
  let a: number, b: number;
  if (Array.isArray(v) && v.length >= 2) {
    a = num(v[0], NaN);
    b = num(v[1], NaN);
  } else if (isObj(v)) {
    a = num(v.d1 ?? v[0] ?? v.a, NaN);
    b = num(v.d2 ?? v[1] ?? v.b, NaN);
  } else return null;
  const ok = (d: number) => Number.isInteger(d) && d >= 1 && d <= 6;
  return ok(a) && ok(b) ? [a, b] : null;
}

/** `{ "7": 3 }`, `{ 7: 3 }`, `[[7, 3], …]` or a length-11 array indexed from horse 2. */
export function decodePositions(v: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  for (let h = 2; h <= 12; h++) out[h] = 0;
  if (Array.isArray(v)) {
    if (v.every((x) => Array.isArray(x) && x.length >= 2)) {
      for (const [h, p] of v as unknown[][]) {
        const horse = num(h, NaN);
        if (horse >= 2 && horse <= 12) out[horse] = Math.max(0, num(p));
      }
    } else if (v.length === 11) {
      v.forEach((p, i) => (out[i + 2] = Math.max(0, num(p))));
    }
  } else if (isObj(v)) {
    for (const [k, p] of Object.entries(v)) {
      const horse = num(k, NaN);
      if (horse >= 2 && horse <= 12) out[horse] = Math.max(0, num(p));
    }
  }
  return out;
}

function decodePhase(v: unknown): Phase {
  const s = str(v).toLowerCase();
  switch (s) {
    case 'lobby':
    case 'scratch':
    case 'race':
    case 'finished':
      return s;
    case 'deal':
    case 'dealing':
    case 'scratching':
      return 'scratch';
    case 'racing':
      return 'race';
    case 'payout':
    case 'done':
    case 'ended':
      return 'finished';
    default:
      return 'lobby';
  }
}

export function decodePlayer(v: unknown): Player | null {
  if (!isObj(v)) return null;
  const id = strOrNull(v.id ?? v.player_id);
  if (!id) return null;
  const hand = Array.isArray(v.hand) ? numArray(v.hand) : null;
  return {
    id,
    name: str(v.name, 'Player').slice(0, 40) || 'Player',
    seat: num(v.seat),
    is_host: bool(v.is_host),
    connected: bool(v.connected, true),
    hand,
    hand_count: numOrNull(v.hand_count ?? v.card_count ?? v.hand_size) ?? (hand ? hand.length : null),
    sips_drunk: num(v.sips_drunk),
    sips_to_give: num(v.sips_to_give),
  };
}

/** Overlay `patch` onto `base`, but only for fields present in the raw object. */
function mergePresent(base: Player, patch: Player, raw: Obj): Player {
  const out: Player = { ...base };
  if ('name' in raw) out.name = patch.name;
  if ('seat' in raw) out.seat = patch.seat;
  if ('is_host' in raw) out.is_host = patch.is_host;
  if ('connected' in raw) out.connected = patch.connected;
  if ('sips_drunk' in raw) out.sips_drunk = patch.sips_drunk;
  if ('sips_to_give' in raw) out.sips_to_give = patch.sips_to_give;
  if (patch.hand) {
    out.hand = patch.hand;
    out.hand_count = patch.hand.length;
  } else if ('hand_count' in raw || 'card_count' in raw) {
    out.hand_count = patch.hand_count;
  }
  return out;
}

function decodeDeadline(v: Obj): number | null {
  const abs = decodeTimestamp(v.turn_deadline ?? v.turn_ends_at ?? v.turn_expires_at);
  if (abs !== null) return abs;
  const ms = numOrNull(v.turn_remaining_ms);
  if (ms !== null) return Date.now() + ms;
  const secs = numOrNull(v.turn_seconds_left ?? v.turn_remaining);
  if (secs !== null) return Date.now() + secs * 1000;
  return null;
}

export function decodeGame(v: unknown): Game | null {
  if (!isObj(v)) return null;
  const log = Array.isArray(v.log)
    ? v.log.map(decodeEvent).filter((e): e is GameEvent => e !== null)
    : [];
  return {
    scratches: numArray(v.scratches).slice(0, 4),
    positions: decodePositions(v.positions),
    pot: num(v.pot),
    turn_seat: numOrNull(v.turn_seat),
    last_roll: decodeDice(v.last_roll),
    winner: numOrNull(v.winner),
    start_hand_size: num(v.start_hand_size),
    log,
    turn_deadline: decodeDeadline(v),
  };
}

export function decodeRoom(v: unknown): Room | null {
  if (!isObj(v)) return null;
  const code = str(v.code).toUpperCase();
  if (!code) return null;
  const players = (Array.isArray(v.players) ? v.players : isObj(v.players) ? Object.values(v.players) : [])
    .map(decodePlayer)
    .filter((p): p is Player => p !== null)
    .sort((a, b) => a.seat - b.seat);
  const game = decodeGame(v.game);
  // The backend identifies whose turn it is by player id, not seat.
  if (game && game.turn_seat === null && isObj(v.game)) {
    const turnId = playerRef(v.game.turn_player_id, v.game.turn_player);
    const turnPlayer = turnId ? players.find((p) => p.id === turnId) : undefined;
    if (turnPlayer) game.turn_seat = turnPlayer.seat;
  }
  let phase = decodePhase(v.phase ?? (isObj(v.game) ? v.game.phase : undefined));
  // A game without a phase hint is clearly in progress.
  if (phase === 'lobby' && game && v.phase === undefined) phase = game.winner ? 'finished' : 'scratch';
  return {
    code,
    players,
    phase,
    game,
    created_at: decodeTimestamp(v.created_at),
    last_active: decodeTimestamp(v.last_active),
  };
}

export function decodeEvent(v: unknown): GameEvent | null {
  if (!isObj(v)) return null;
  const kind = str(v.kind ?? v.event ?? v.name);
  if (!kind) return null;
  const pid = playerRef(v.player_id, v.player, v.by, v.roller);
  switch (kind) {
    case 'rolled': {
      const dice = decodeDice(v.dice ?? v.roll ?? (v.d1 !== undefined ? [v.d1, v.d2] : null));
      if (!dice) return null;
      return { kind, player_id: pid, dice, sum: num(v.sum, dice[0] + dice[1]) };
    }
    case 'scratched': {
      const horse = numOrNull(v.horse ?? v.sum);
      if (horse === null) return null;
      return { kind, horse, penalty: num(v.penalty ?? v.order, 0) };
    }
    case 'moved': {
      const horse = numOrNull(v.horse ?? v.sum);
      if (horse === null) return null;
      return { kind, horse, position: num(v.position ?? v.pos ?? v.steps) };
    }
    case 'penalty':
      return {
        kind,
        player_id: pid,
        sips: num(v.sips ?? v.amount ?? v.penalty),
        horse: numOrNull(v.horse),
        // The backend calls a card-holder's scratch penalty `scratched`.
        reason: v.reason === 'scratched' ? 'scratched_cards' : strOrNull(v.reason),
      };
    case 'won': {
      const horse = numOrNull(v.horse ?? v.winner);
      return horse === null ? null : { kind, horse };
    }
    case 'payout': {
      let shares: Array<{ player_id: string; sips: number }> = [];
      if (Array.isArray(v.shares)) {
        shares = v.shares
          .filter(isObj)
          .map((s) => ({ player_id: playerRef(s.player_id, s.player) ?? '', sips: num(s.sips) }))
          .filter((s) => s.player_id);
      } else if (isObj(v.shares)) {
        shares = Object.entries(v.shares).map(([player_id, sips]) => ({ player_id, sips: num(sips) }));
      } else if (pid && v.sips !== undefined) {
        // The backend sends one `payout` event per winning player.
        shares = [{ player_id: pid, sips: num(v.sips) }];
      }
      return { kind, shares };
    }
    case 'player_joined':
    case 'player_left':
      return { kind, player_id: pid, name: strOrNull(v.name ?? (isObj(v.player) ? v.player.name : null)) };
    case 'turn_skipped':
      return { kind, player_id: pid, reason: strOrNull(v.reason) };
    default:
      return { kind: 'unknown', raw_kind: kind, raw: v };
  }
}

function decodeOne(m: unknown): ServerMessage[] {
  if (!isObj(m)) return [];
  const type = str(m.type);
  switch (type) {
    case 'joined': {
      const token = str(m.token);
      const player_id = playerRef(m.player_id, m.player, m.you);
      if (!token || !player_id) return [];
      return [{ type, code: str(m.code).toUpperCase(), player_id, token }];
    }
    case 'snapshot':
    case 'state': {
      const room = decodeRoom(m.room ?? m.state);
      if (!room) return [];
      let you_id = playerRef(m.you, m.you_id, m.player_id);
      // `you` may be a full player or a partial view (the backend sends just
      // `{player_id, hand}`). Merge only the fields it actually carries, so
      // decodePlayer's defaults (is_host: false, name: 'Player'…) never
      // overwrite the real values from the room's player list.
      const you = decodePlayer(m.you);
      if (you && isObj(m.you)) {
        you_id = you.id;
        const i = room.players.findIndex((p) => p.id === you.id);
        if (i >= 0) room.players[i] = mergePresent(room.players[i], you, m.you);
      }
      return [{ type: 'snapshot', room, you_id }];
    }
    case 'event': {
      const event = decodeEvent(isObj(m.event) ? m.event : m);
      return event ? [{ type, event }] : [];
    }
    case 'events':
    case 'batch': {
      const list = Array.isArray(m.events) ? m.events : Array.isArray(m.messages) ? m.messages : [];
      return list.flatMap((x) =>
        isObj(x) && !x.type && (x.kind || x.event) ? decodeOne({ type: 'event', event: x }) : decodeOne(x),
      );
    }
    case 'error':
      return [
        {
          type,
          code: str(m.code ?? (isObj(m.error) ? m.error.code : '')) || 'unknown',
          message: str(m.message ?? m.detail ?? (isObj(m.error) ? m.error.message : '')),
        },
      ];
    default:
      return [];
  }
}

/** Decode a raw frame (string or parsed JSON) into zero or more messages. */
export function decodeServerMessages(raw: unknown): ServerMessage[] {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      console.warn('[ws] dropped non-JSON frame', raw.slice(0, 200));
      return [];
    }
  }
  const out = Array.isArray(data) ? data.flatMap(decodeOne) : decodeOne(data);
  if (out.length === 0) console.warn('[ws] dropped unrecognised frame', data);
  return out;
}
