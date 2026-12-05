/**
 * A small, I/O-free implementation of the rules in docs/SPEC.md §1, used only
 * by the mock transport so the UI is fully playable before the backend exists.
 * The Python engine is the real source of truth; this mirrors its behaviour.
 */
import type { GameEvent, Phase } from '../../api/protocol';
import {
  COPIES_PER_HORSE,
  HORSES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SCRATCH_PENALTIES,
  STEPS,
  startHandSize,
} from '../../lib/rules';

export type Rng = () => number;

export interface EnginePlayer {
  id: string;
  name: string;
  seat: number;
  is_host: boolean;
  connected: boolean;
  hand: number[];
  sips_drunk: number;
  sips_to_give: number;
}

export interface EngineGame {
  scratches: number[];
  positions: Record<number, number>;
  pot: number;
  turn_seat: number;
  last_roll: [number, number] | null;
  winner: number | null;
  start_hand_size: number;
  log: GameEvent[];
  turn_deadline: number | null;
}

export interface EngineRoom {
  code: string;
  players: EnginePlayer[];
  phase: Phase;
  game: EngineGame | null;
  created_at: number;
  last_active: number;
}

export class EngineError extends Error {
  readonly code: string;
  constructor(code: string, message = code) {
    super(message);
    this.code = code;
  }
}

const LOG_LIMIT = 100;

export function newRoom(code: string, now = Date.now()): EngineRoom {
  return { code, players: [], phase: 'lobby', game: null, created_at: now, last_active: now };
}

export function buildDeck(exclude: readonly number[] = []): number[] {
  const deck: number[] = [];
  for (const h of HORSES) {
    if (exclude.includes(h)) continue;
    for (let i = 0; i < COPIES_PER_HORSE; i++) deck.push(h);
  }
  return deck;
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function rollDice(rng: Rng): [number, number] {
  const d = () => 1 + Math.floor(rng() * 6);
  return [d(), d()];
}

/** Winners split the pot by card count, each share rounded up. */
export function payoutShares(
  pot: number,
  holders: ReadonlyArray<{ id: string; count: number }>,
): Array<{ player_id: string; sips: number }> {
  const total = holders.reduce((s, h) => s + h.count, 0);
  if (total === 0 || pot === 0) return [];
  return holders.map((h) => ({ player_id: h.id, sips: Math.ceil((pot * h.count) / total) }));
}

const bySeat = (room: EngineRoom) => [...room.players].sort((a, b) => a.seat - b.seat);
const sortHand = (hand: number[]) => hand.sort((a, b) => a - b);
const inPlay = (room: EngineRoom) => room.phase === 'scratch' || room.phase === 'race';

function record(room: EngineRoom, events: GameEvent[]): GameEvent[] {
  room.last_active = Date.now();
  if (room.game) {
    room.game.log.push(...events);
    if (room.game.log.length > LOG_LIMIT) room.game.log.splice(0, room.game.log.length - LOG_LIMIT);
  }
  return events;
}

export function currentPlayer(room: EngineRoom): EnginePlayer | null {
  if (!room.game || !inPlay(room)) return null;
  return room.players.find((p) => p.seat === room.game!.turn_seat) ?? null;
}

function transferHost(room: EngineRoom): void {
  if (room.players.some((p) => p.is_host) || room.players.length === 0) return;
  const order = bySeat(room);
  const next = order.find((p) => p.connected) ?? order[0];
  next.is_host = true;
}

/** Move to the next seat after `fromSeat`, skipping disconnected players. */
export function advanceTurn(room: EngineRoom, fromSeat = room.game?.turn_seat ?? -1): GameEvent[] {
  const g = room.game;
  const order = bySeat(room);
  if (!g || order.length === 0) return [];
  const events: GameEvent[] = [];
  let seat = fromSeat;
  for (let i = 0; i < order.length; i++) {
    const next = order.find((p) => p.seat > seat) ?? order[0];
    seat = next.seat;
    if (next.connected) break;
    events.push({ kind: 'turn_skipped', player_id: next.id, reason: 'disconnected' });
  }
  g.turn_seat = seat;
  g.turn_deadline = null;
  return events;
}

export function addPlayer(room: EngineRoom, id: string, name: string, rng: Rng): GameEvent[] {
  if (room.players.length >= MAX_PLAYERS) throw new EngineError('room_full');
  const seat = room.players.reduce((m, p) => Math.max(m, p.seat), -1) + 1;
  const player: EnginePlayer = {
    id,
    name,
    seat,
    is_host: room.players.length === 0,
    connected: true,
    hand: [],
    sips_drunk: 0,
    sips_to_give: 0,
  };
  // Mid-game joiners get a fresh virtual deck minus scratched horses (§1).
  if (room.game && inPlay(room)) {
    const deck = shuffle(buildDeck(room.game.scratches), rng);
    player.hand = sortHand(deck.slice(0, room.game.start_hand_size));
  }
  room.players.push(player);
  return record(room, [{ kind: 'player_joined', player_id: id, name }]);
}

export function removePlayer(room: EngineRoom, id: string): GameEvent[] {
  const idx = room.players.findIndex((p) => p.id === id);
  if (idx < 0) return [];
  const [gone] = room.players.splice(idx, 1);
  const events: GameEvent[] = [{ kind: 'player_left', player_id: gone.id, name: gone.name }];
  if (gone.is_host) transferHost(room);
  if (room.game && inPlay(room) && room.game.turn_seat === gone.seat) {
    events.push(...advanceTurn(room, gone.seat));
  }
  return record(room, events);
}

export function setConnected(room: EngineRoom, id: string, connected: boolean): GameEvent[] {
  const p = room.players.find((x) => x.id === id);
  if (!p) return [];
  p.connected = connected;
  if (!connected && p.is_host) {
    p.is_host = false;
    transferHost(room);
    if (!room.players.some((x) => x.is_host)) p.is_host = true;
  }
  if (!connected && room.game && inPlay(room) && room.game.turn_seat === p.seat) {
    return record(room, [
      { kind: 'turn_skipped', player_id: p.id, reason: 'disconnected' },
      ...advanceTurn(room),
    ]);
  }
  return [];
}

export function startGame(room: EngineRoom, rng: Rng): GameEvent[] {
  if (room.players.length < MIN_PLAYERS) throw new EngineError('not_enough_players');
  if (inPlay(room)) throw new EngineError('bad_phase');
  const order = bySeat(room);
  const deck = shuffle(buildDeck(), rng);
  for (const p of order) {
    p.hand = [];
    p.sips_to_give = 0;
  }
  deck.forEach((card, i) => order[i % order.length].hand.push(card));
  for (const p of order) sortHand(p.hand);

  room.game = {
    scratches: [],
    positions: Object.fromEntries(HORSES.map((h) => [h, 0])),
    pot: 0,
    turn_seat: order[0].seat,
    last_roll: null,
    winner: null,
    start_hand_size: startHandSize(order.length),
    log: [],
    turn_deadline: null,
  };
  room.phase = 'scratch';
  const events = order[0].connected ? [] : advanceTurn(room, order[0].seat);
  return record(room, events);
}

export function skipTurn(room: EngineRoom, reason: string): GameEvent[] {
  const cur = currentPlayer(room);
  if (!cur) return [];
  return record(room, [{ kind: 'turn_skipped', player_id: cur.id, reason }, ...advanceTurn(room)]);
}

export function applyRoll(room: EngineRoom, playerId: string, dice: [number, number]): GameEvent[] {
  const g = room.game;
  if (!g || !inPlay(room)) throw new EngineError('bad_phase');
  const roller = room.players.find((p) => p.id === playerId);
  if (!roller) throw new EngineError('not_in_room');
  if (roller.seat !== g.turn_seat) throw new EngineError('not_your_turn');

  const sum = dice[0] + dice[1];
  g.last_roll = dice;
  const events: GameEvent[] = [{ kind: 'rolled', player_id: roller.id, dice, sum }];
  const drink = (p: EnginePlayer, sips: number, reason: string) => {
    p.sips_drunk += sips;
    g.pot += sips;
    events.push({ kind: 'penalty', player_id: p.id, sips, horse: sum, reason });
  };

  const already = g.scratches.indexOf(sum);
  if (already >= 0) {
    drink(roller, already + 1, 'rolled_scratched');
  } else if (room.phase === 'scratch') {
    g.scratches.push(sum);
    const penalty = SCRATCH_PENALTIES[g.scratches.length - 1];
    events.push({ kind: 'scratched', horse: sum, penalty });
    for (const p of bySeat(room)) {
      const count = p.hand.filter((c) => c === sum).length;
      if (count > 0) {
        drink(p, penalty * count, 'scratched_cards');
        p.hand = p.hand.filter((c) => c !== sum);
      }
    }
    if (g.scratches.length === SCRATCH_PENALTIES.length) room.phase = 'race';
  } else {
    g.positions[sum] = (g.positions[sum] ?? 0) + 1;
    events.push({ kind: 'moved', horse: sum, position: g.positions[sum] });
    if (g.positions[sum] >= STEPS[sum]) {
      g.winner = sum;
      g.turn_deadline = null;
      room.phase = 'finished';
      events.push({ kind: 'won', horse: sum });
      const holders = room.players
        .map((p) => ({ id: p.id, count: p.hand.filter((c) => c === sum).length }))
        .filter((h) => h.count > 0);
      const shares = payoutShares(g.pot, holders);
      for (const s of shares) {
        const p = room.players.find((x) => x.id === s.player_id);
        if (p) p.sips_to_give += s.sips;
      }
      events.push({ kind: 'payout', shares });
      return record(room, events);
    }
  }

  events.push(...advanceTurn(room));
  return record(room, events);
}
