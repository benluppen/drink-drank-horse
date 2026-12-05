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

const HORSE_COLORS: Readonly<Record<number, string>> = {
  2: '#ff5d5d',
  3: '#ff8a3d',
  4: '#ffc53d',
  5: '#b5e550',
  6: '#3ddc84',
  7: '#22d3c5',
  8: '#3fb6ff',
  9: '#6c8cff',
  10: '#a274ff',
  11: '#e05cff',
  12: '#ff5cae',
};

export function horseColor(horse: number): string {
  return HORSE_COLORS[horse] ?? '#9aa0c3';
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
