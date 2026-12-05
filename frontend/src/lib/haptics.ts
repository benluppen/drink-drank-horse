/** `navigator.vibrate` where supported (Android); silently a no-op on iOS. */
export function buzz(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}

export const DRINK_BUZZ = [90, 60, 90];
export const TURN_BUZZ = 40;
