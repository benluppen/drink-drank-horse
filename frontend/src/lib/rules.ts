/** Fixed game constants from docs/SPEC.md §1. */

export const HORSES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const STEPS: Readonly<Record<number, number>> = {
  2: 3,
  3: 6,
  4: 8,
  5: 11,
  6: 14,
  7: 17,
  8: 14,
  9: 11,
  10: 8,
  11: 6,
  12: 3,
};

export const MAX_STEPS = 17;
export const SCRATCH_PENALTIES = [1, 2, 3, 4] as const;
export const COPIES_PER_HORSE = 4;
export const DECK_SIZE = HORSES.length * COPIES_PER_HORSE; // 44
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const TURN_MS = 60_000;
export const CODE_LENGTH = 4;
export const NAME_MAX = 20;

/**
 * Standard racing saddle-cloth colours: each horse wears the cloth for its
 * number, with the matching number colour printed on it.
 */
const SADDLE_CLOTHS: Readonly<Record<number, { cloth: string; number: string }>> = {
  2: { cloth: '#f4f1e8', number: '#111111' },
  3: { cloth: '#1f5fd1', number: '#ffffff' },
  4: { cloth: '#f2cf1d', number: '#111111' },
  5: { cloth: '#1f9a4a', number: '#ffffff' },
  6: { cloth: '#1a1a1a', number: '#f2cf1d' },
  7: { cloth: '#f07a1a', number: '#111111' },
  8: { cloth: '#f59ac0', number: '#111111' },
  9: { cloth: '#25c2c2', number: '#111111' },
  10: { cloth: '#7b3fb8', number: '#ffffff' },
  11: { cloth: '#9a9a9a', number: '#c8102e' },
  12: { cloth: '#a6e02a', number: '#111111' },
};

/** The horse's saddle-cloth colour. */
export function horseColor(horse: number): string {
  return SADDLE_CLOTHS[horse]?.cloth ?? '#9a9a9a';
}

/** The colour of the number printed on the horse's saddle cloth. */
export function horseNumberColor(horse: number): string {
  return SADDLE_CLOTHS[horse]?.number ?? '#111111';
}

/** Coat and mane/leg colours for the top-down horse tokens: a mix of real coat colours. */
const COATS: ReadonlyArray<{ coat: string; mane: string }> = [
  { coat: '#7b4a2b', mane: '#2a1a10' }, // bay
  { coat: '#a35a2c', mane: '#4a2410' }, // chestnut
  { coat: '#c99a55', mane: '#f1e3c2' }, // palomino
  { coat: '#2a1d16', mane: '#0d0806' }, // black
  { coat: '#a8a29a', mane: '#5f5a54' }, // grey
  { coat: '#5a3520', mane: '#1c0f07' }, // dark bay
];

/** The horse's coat (body) and mane (mane, tail and legs) colours. */
export function horseCoat(horse: number): { coat: string; mane: string } {
  return COATS[(horse - 2 + COATS.length) % COATS.length];
}

/** 1–4 if the horse is scratched (its penalty), otherwise null. */
export function scratchPenalty(scratches: readonly number[], horse: number): number | null {
  const i = scratches.indexOf(horse);
  return i < 0 ? null : i + 1;
}

/** Card counts per horse, sorted by horse number. */
export function countCards(hand: readonly number[]): Array<{ horse: number; count: number }> {
  const counts = new Map<number, number>();
  for (const c of hand) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([horse, count]) => ({ horse, count }));
}

export function startHandSize(players: number): number {
  return Math.max(1, Math.floor(DECK_SIZE / Math.max(1, players)));
}

export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, CODE_LENGTH);
}

export function isValidCode(code: string): boolean {
  return new RegExp(`^[A-Z]{${CODE_LENGTH}}$`).test(code);
}

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}
