/**
 * Gait for a horse token moving one step up its lane, so the legs match the movement.
 *
 * The token slides at a constant speed for `ms`. Each stride takes `strideMs`; a hoof is
 * down for the first 55% of a stride, sliding back by 2 × `reach` (in the horse SVG's
 * 30-unit-wide coordinates). `reach` is chosen so that slide equals how far the body moves
 * meanwhile, which keeps the hoof planted on the turf. See Horse.svelte for the animation.
 */
export interface Gait {
  /** How long the move takes, in ms. */
  ms: number;
  /** How long one stride takes, in ms. */
  strideMs: number;
  /** How far each hoof travels either side of rest, in SVG units. */
  reach: number;
}

/** Width of the horse SVG's viewBox, in its own units. */
export const HORSE_UNITS_WIDE = 30;
/** Height ÷ width of the horse SVG. */
export const HORSE_ASPECT = 70 / 30;

const STANCE = 0.55; // share of a stride a hoof spends on the ground
const STRIDE_PX = 20; // a comfortable stride length on screen
const MIN_STRIDES = 2;
const MAX_REACH = 11;

export function gaitFor(stepPx: number, tokenWidthPx: number): Gait {
  const distance = Math.max(0, stepPx);
  const strides = Math.max(MIN_STRIDES, Math.round(distance / STRIDE_PX));
  const ms = Math.round(Math.min(1000, Math.max(480, 300 + distance * 6)));
  const pxPerUnit = tokenWidthPx / HORSE_UNITS_WIDE;
  const reach =
    pxPerUnit > 0 ? Math.min(MAX_REACH, (STANCE * (distance / strides)) / (2 * pxPerUnit)) : 0;
  return { ms, strideMs: Math.round(ms / strides), reach: Math.round(reach * 10) / 10 };
}
