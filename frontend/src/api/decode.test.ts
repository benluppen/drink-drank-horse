import { describe, expect, it, vi } from 'vitest';
import { decodePositions, decodeServerMessages, decodeTimestamp } from './decode';

const room = {
  code: 'abcd',
  phase: 'race',
  players: [
    { id: 'p2', name: 'Bo', seat: 1, is_host: false, connected: true, hand: null, sips_drunk: 2, sips_to_give: 0 },
    { id: 'p1', name: 'Ana', seat: 0, is_host: true, connected: true, hand: [7, 7, 9], sips_drunk: 0, sips_to_give: 0 },
  ],
  game: {
    scratches: [5, 9, 2, 11],
    positions: { '7': 3, '8': 1 },
    pot: 12,
    turn_seat: 1,
    last_roll: [3, 4],
    winner: null,
    start_hand_size: 22,
    log: [{ kind: 'rolled', player_id: 'p1', dice: [3, 4], sum: 7 }],
  },
  created_at: '2026-12-04T20:00:00Z',
  last_active: 1764878400,
};

describe('decodeServerMessages', () => {
  it('normalizes a snapshot: string dict keys, sorting, code case, timestamps', () => {
    const [msg] = decodeServerMessages(JSON.stringify({ type: 'snapshot', room, you: 'p1' }));
    expect(msg.type).toBe('snapshot');
    if (msg.type !== 'snapshot') return;
    expect(msg.room.code).toBe('ABCD');
    expect(msg.you_id).toBe('p1');
    expect(msg.room.players.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(msg.room.game?.positions[7]).toBe(3);
    expect(msg.room.game?.positions[12]).toBe(0);
    expect(msg.room.game?.last_roll).toEqual([3, 4]);
    expect(msg.room.game?.log[0]).toMatchObject({ kind: 'rolled', sum: 7 });
    expect(msg.room.created_at).toBe(Date.parse('2026-12-04T20:00:00Z'));
    expect(msg.room.last_active).toBe(1764878400 * 1000);
    expect(msg.room.players[0].hand_count).toBe(3);
  });

  it('merges a full `you` player object (with hand) into the room', () => {
    const r = structuredClone(room);
    r.players[1].hand = null;
    const [msg] = decodeServerMessages({ type: 'snapshot', room: r, you: { ...room.players[1], hand: [2, 3] } });
    if (msg.type !== 'snapshot') throw new Error('expected snapshot');
    expect(msg.you_id).toBe('p1');
    expect(msg.room.players.find((p) => p.id === 'p1')?.hand).toEqual([2, 3]);
  });

  it('handles the FastAPI backend snapshot shape without clobbering player fields', () => {
    // Exactly what backend/app/schemas.py sends: `you` is {player_id, hand},
    // players carry hand_size, and the turn is identified by player id.
    const backendSnapshot = {
      type: 'snapshot',
      server_time: 1764878400.5,
      room: {
        code: 'WXYZ',
        phase: 'scratch',
        players: [
          { id: 'h1', name: 'Kaitlin', seat: 0, is_host: true, connected: true, hand_size: 22, sips_drunk: 3, sips_to_give: 0 },
          { id: 'g1', name: 'Ben', seat: 1, is_host: false, connected: true, hand_size: 22, sips_drunk: 1, sips_to_give: 0 },
        ],
        game: {
          scratches: [7],
          positions: { '2': 0, '7': 0 },
          pot: 4,
          turn_player_id: 'g1',
          turn_number: 2,
          turn_deadline: 1764878460.5,
          last_roll: [3, 4],
          winner: null,
        },
        rules: { track_lengths: {}, scratch_penalties: [1, 2, 3, 4], turn_timeout_seconds: 60, min_players: 2, max_players: 12 },
      },
      you: { player_id: 'h1', hand: [2, 5, 5] },
    };
    const [msg] = decodeServerMessages(backendSnapshot);
    if (msg.type !== 'snapshot') throw new Error('expected snapshot');
    const me = msg.room.players.find((p) => p.id === 'h1');
    expect(msg.you_id).toBe('h1');
    expect(me).toMatchObject({ name: 'Kaitlin', seat: 0, is_host: true, sips_drunk: 3, hand: [2, 5, 5], hand_count: 3 });
    expect(msg.room.players.find((p) => p.id === 'g1')?.hand_count).toBe(22);
    expect(msg.room.game?.turn_seat).toBe(1);
    expect(msg.room.game?.turn_deadline).toBe(1764878460500);
  });

  it('decodes backend per-player payout events and scratch penalty reasons', () => {
    const [payout] = decodeServerMessages({ type: 'event', event: { kind: 'payout', player_id: 'h1', cards: 2, sips: 4 } });
    expect(payout).toMatchObject({ event: { kind: 'payout', shares: [{ player_id: 'h1', sips: 4 }] } });
    const [penalty] = decodeServerMessages({
      type: 'event',
      event: { kind: 'penalty', player_id: 'h1', horse: 7, sips: 2, reason: 'scratched' },
    });
    expect(penalty).toMatchObject({ event: { kind: 'penalty', reason: 'scratched_cards' } });
  });

  it('accepts events flat or nested, and batches', () => {
    const flat = decodeServerMessages({ type: 'event', kind: 'moved', horse: 7, position: 4 });
    const nested = decodeServerMessages({ type: 'event', event: { kind: 'moved', horse: '7', position: '4' } });
    expect(flat).toEqual(nested);
    const batch = decodeServerMessages([
      { type: 'event', kind: 'won', horse: 7 },
      { type: 'error', code: 'room_full', message: 'full' },
    ]);
    expect(batch.map((m) => m.type)).toEqual(['event', 'error']);
  });

  it('keeps unknown event kinds as `unknown` rather than dropping them', () => {
    const [msg] = decodeServerMessages({ type: 'event', kind: 'confetti', amount: 3 });
    expect(msg).toMatchObject({ type: 'event', event: { kind: 'unknown', raw_kind: 'confetti' } });
  });

  it('resolves player refs given as objects', () => {
    const [msg] = decodeServerMessages({
      type: 'event',
      kind: 'penalty',
      player: { id: 'p9', name: 'Cy' },
      sips: 3,
    });
    expect(msg).toMatchObject({ event: { kind: 'penalty', player_id: 'p9', sips: 3 } });
  });

  it('decodes payout shares as a list or a map', () => {
    const [a] = decodeServerMessages({ type: 'event', kind: 'payout', shares: [{ player_id: 'p1', sips: 5 }] });
    const [b] = decodeServerMessages({ type: 'event', kind: 'payout', shares: { p1: 5 } });
    expect(a).toEqual(b);
  });

  it('drops garbage without throwing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(decodeServerMessages('not json')).toEqual([]);
    expect(decodeServerMessages({ type: 'snapshot' })).toEqual([]);
    expect(decodeServerMessages({ type: 'joined', code: 'ABCD' })).toEqual([]);
    expect(decodeServerMessages(null)).toEqual([]);
    expect(decodeServerMessages({ type: 'event', kind: 'rolled', dice: [0, 9] })).toEqual([]);
    warn.mockRestore();
  });

  it('maps relative turn time to an absolute deadline', () => {
    const before = Date.now();
    const [msg] = decodeServerMessages({
      type: 'snapshot',
      room: { ...room, game: { ...room.game, turn_seconds_left: 42 } },
    });
    if (msg.type !== 'snapshot') throw new Error('expected snapshot');
    const d = msg.room.game!.turn_deadline!;
    expect(d).toBeGreaterThanOrEqual(before + 42_000);
    expect(d).toBeLessThan(before + 43_000);
  });

  it('reads error details from several shapes', () => {
    expect(decodeServerMessages({ type: 'error', error: { code: 'room_not_found', message: 'x' } })).toEqual([
      { type: 'error', code: 'room_not_found', message: 'x' },
    ]);
    expect(decodeServerMessages({ type: 'error', detail: 'oops' })).toEqual([
      { type: 'error', code: 'unknown', message: 'oops' },
    ]);
  });
});

describe('helpers', () => {
  it('decodePositions handles pairs and 11-length arrays', () => {
    expect(decodePositions([[7, 2]])[7]).toBe(2);
    expect(decodePositions([0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0])[7]).toBe(5);
  });
  it('decodeTimestamp handles seconds, ms, ISO, junk', () => {
    expect(decodeTimestamp(1_700_000_000)).toBe(1_700_000_000_000);
    expect(decodeTimestamp(1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(decodeTimestamp('2026-01-01T00:00:00Z')).toBe(Date.parse('2026-01-01T00:00:00Z'));
    expect(decodeTimestamp('nope')).toBeNull();
    expect(decodeTimestamp(null)).toBeNull();
  });
});
