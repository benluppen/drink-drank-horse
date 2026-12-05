/**
 * The app's view of the WebSocket protocol (docs/SPEC.md §3–4).
 *
 * These are the *normalized* types the UI consumes. Raw frames from the server
 * are never used directly: they go through `decode.ts`, which validates,
 * defaults and reshapes them into these types. When the backend lands and
 * `types.gen.ts` is generated from the Pydantic models, only `decode.ts` (and
 * the outgoing `ClientMessage` shape, if it changes) needs to follow it — the
 * screens and components stay untouched.
 */

export type Phase = 'lobby' | 'scratch' | 'race' | 'finished';
export type PlayerId = string;
export type Dice = [number, number];

export interface Player {
  id: PlayerId;
  name: string;
  seat: number;
  is_host: boolean;
  connected: boolean;
  /** Only present for the receiving player; null for everyone else. */
  hand: number[] | null;
  /** Optional extension: other players' card counts (null when not sent). */
  hand_count: number | null;
  sips_drunk: number;
  sips_to_give: number;
}

export interface Game {
  scratches: number[];
  positions: Record<number, number>;
  pot: number;
  turn_seat: number | null;
  last_roll: Dice | null;
  winner: number | null;
  start_hand_size: number;
  log: GameEvent[];
  /**
   * Optional extension: epoch ms when the current turn auto-skips. The server
   * can send it as `turn_deadline` / `turn_ends_at` (absolute) or
   * `turn_remaining_ms` / `turn_seconds_left` (relative, skew-free). If absent
   * the client estimates 60s from when it saw the turn change.
   */
  turn_deadline: number | null;
}

export interface Room {
  code: string;
  players: Player[];
  phase: Phase;
  game: Game | null;
  created_at: number | null;
  last_active: number | null;
}

export type GameEvent =
  | { kind: 'rolled'; player_id: PlayerId | null; dice: Dice; sum: number }
  | { kind: 'scratched'; horse: number; penalty: number }
  | { kind: 'moved'; horse: number; position: number }
  | {
      kind: 'penalty';
      player_id: PlayerId | null;
      sips: number;
      horse: number | null;
      reason: string | null;
    }
  | { kind: 'won'; horse: number }
  | { kind: 'payout'; shares: Array<{ player_id: PlayerId; sips: number }> }
  | { kind: 'player_joined'; player_id: PlayerId | null; name: string | null }
  | { kind: 'player_left'; player_id: PlayerId | null; name: string | null }
  | { kind: 'turn_skipped'; player_id: PlayerId | null; reason: string | null }
  | { kind: 'unknown'; raw_kind: string; raw: Record<string, unknown> };

export type GameEventKind = GameEvent['kind'];

// ---------------------------------------------------------------------------
// Server → client

export type ServerMessage =
  | { type: 'joined'; code: string; player_id: PlayerId; token: string }
  | { type: 'snapshot'; room: Room; you_id: PlayerId | null }
  | { type: 'event'; event: GameEvent }
  | { type: 'error'; code: string; message: string };

// ---------------------------------------------------------------------------
// Client → server (discriminated on `type`, sent as-is)

export type ClientMessage =
  | { type: 'create_room'; name: string }
  | { type: 'join_room'; code: string; name: string }
  | { type: 'resume'; token: string }
  | { type: 'start_game' }
  | { type: 'roll' }
  | { type: 'rematch' }
  | { type: 'kick'; player_id: PlayerId }
  | { type: 'leave' };

export type SessionMessage = Extract<ClientMessage, { type: 'create_room' | 'join_room' | 'resume' }>;

/** Error codes the UI has friendly copy for. Unknown codes still render. */
export const KNOWN_ERRORS = {
  room_not_found: 'No room with that code. Check the letters and try again.',
  room_full: 'That room is full (12 players max).',
  invalid_token: 'Your previous session has ended.',
  session_expired: 'Your previous session has ended.',
  not_your_turn: "Hang on — it's not your turn.",
  not_host: 'Only the host can do that.',
  not_enough_players: 'You need at least 2 players to start.',
  bad_phase: "You can't do that right now.",
  invalid_name: 'Pick a name between 1 and 20 characters.',
  not_connected: 'Not connected. Trying to reconnect…',
} as const satisfies Record<string, string>;

export function errorText(code: string, fallback?: string): string {
  return (KNOWN_ERRORS as Record<string, string>)[code] ?? (fallback || 'Something went wrong.');
}
