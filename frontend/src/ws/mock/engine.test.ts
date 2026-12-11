import { describe, expect, it } from 'vitest';
import { STEPS } from '../../lib/rules';
import * as E from './engine';

/** Deterministic RNG (mulberry32). */
function seeded(seed: number): E.Rng {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roomWith(n: number, rng = seeded(1)) {
  const room = E.newRoom('TEST');
  for (let i = 0; i < n; i++) E.addPlayer(room, `p${i}`, `P${i}`, rng);
  return room;
}

const dice = (sum: number): [number, number] => (sum <= 7 ? [1, sum - 1] : [6, sum - 6]);

describe('mock engine', () => {
  it('deals all 44 cards round-robin', () => {
    const room = roomWith(3);
    E.startGame(room, seeded(2));
    const sizes = room.players.map((p) => p.hand.length);
    expect(sizes.reduce((a, b) => a + b)).toBe(44);
    expect(sizes).toEqual([15, 15, 14]);
    expect(room.game?.start_hand_size).toBe(14);
    expect(room.phase).toBe('scratch');
  });

  it('scratches the first four distinct sums at 1–4 sips per card', () => {
    const room = roomWith(2);
    E.startGame(room, seeded(3));
    const held = room.players.map((p) => p.hand.filter((c) => c === 7).length);
    E.applyRoll(room, 'p0', dice(7));
    expect(room.game?.scratches).toEqual([7]);
    room.players.forEach((p, i) => {
      expect(p.sips_drunk).toBe(held[i] * 1);
      expect(p.hand).not.toContain(7);
    });

    // Rolling an already-scratched sum: roller drinks its penalty, no new scratch.
    const before = room.players[1].sips_drunk;
    E.applyRoll(room, 'p1', dice(7));
    expect(room.game?.scratches).toEqual([7]);
    expect(room.players[1].sips_drunk).toBe(before + 1);

    E.applyRoll(room, 'p0', dice(2));
    E.applyRoll(room, 'p1', dice(12));
    E.applyRoll(room, 'p0', dice(3));
    expect(room.game?.scratches).toEqual([7, 2, 12, 3]);
    expect(room.phase).toBe('race');
  });

  it('rejects out-of-turn rolls', () => {
    const room = roomWith(2);
    E.startGame(room, seeded(4));
    expect(() => E.applyRoll(room, 'p1', [1, 1])).toThrowError(E.EngineError);
  });

  it('runs a full race to a winner and pays out', () => {
    const rng = seeded(5);
    const room = roomWith(4, rng);
    E.startGame(room, rng);
    let guard = 0;
    while (room.phase !== 'finished' && guard++ < 5000) {
      E.applyRoll(room, E.currentPlayer(room)!.id, E.rollDice(rng));
    }
    const g = room.game!;
    expect(g.winner).not.toBeNull();
    expect(g.positions[g.winner!]).toBe(STEPS[g.winner!]);
    for (const p of room.players) {
      expect(p.sips_to_give).toBe(p.hand.filter((c) => c === g.winner).length);
    }
  });

  it('pays out one sip per winning card held', () => {
    expect(
      E.payoutShares([
        { id: 'a', count: 1 },
        { id: 'b', count: 2 },
        { id: 'c', count: 0 },
      ]),
    ).toEqual([
      { player_id: 'a', sips: 1 },
      { player_id: 'b', sips: 2 },
    ]);
  });

  it('deals a late joiner a full hand with no scratched horses', () => {
    const rng = seeded(6);
    const room = roomWith(3, rng);
    E.startGame(room, rng);
    E.applyRoll(room, 'p0', dice(6));
    E.applyRoll(room, 'p1', dice(8));
    E.addPlayer(room, 'late', 'Late', rng);
    const late = room.players.find((p) => p.id === 'late')!;
    expect(late.hand).toHaveLength(14);
    expect(late.hand).not.toContain(6);
    expect(late.hand).not.toContain(8);
    expect(late.seat).toBe(3);
  });

  it('passes host to the lowest connected seat and skips the leaver’s turn', () => {
    const room = roomWith(3);
    E.startGame(room, seeded(7));
    E.setConnected(room, 'p1', false);
    E.removePlayer(room, 'p0');
    expect(room.players.find((p) => p.is_host)?.id).toBe('p2');
    expect(E.currentPlayer(room)?.id).toBe('p2'); // p1 is offline → skipped
  });
});
