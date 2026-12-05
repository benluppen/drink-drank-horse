import { describe, expect, it } from 'vitest';
import { gaitFor, HORSE_UNITS_WIDE } from './gallop';

describe('gaitFor', () => {
  it('keeps a hoof planted: its slide while down equals the body’s travel', () => {
    for (const [stepPx, tokenW] of [
      [20, 26],
      [45, 26],
      [113, 26],
      [60, 22],
    ]) {
      const g = gaitFor(stepPx, tokenW);
      const strides = Math.round(g.ms / g.strideMs);
      const bodyPxWhileDown = 0.55 * (stepPx / strides);
      const hoofPx = 2 * g.reach * (tokenW / HORSE_UNITS_WIDE);
      expect(hoofPx).toBeCloseTo(bodyPxWhileDown, 0);
    }
  });

  it('takes more, faster strides for longer steps', () => {
    const short = gaitFor(20, 26);
    const long = gaitFor(113, 26);
    expect(short.ms).toBe(480);
    expect(long.ms).toBe(978);
    expect(long.ms / long.strideMs).toBeGreaterThan(short.ms / short.strideMs);
  });

  it('is safe before the track has been measured', () => {
    expect(gaitFor(-10, 0)).toEqual({ ms: 480, strideMs: 240, reach: 0 });
  });
});
