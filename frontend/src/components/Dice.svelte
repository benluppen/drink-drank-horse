<script lang="ts">
  /**
   * Two 3D dice. On a new roll they're thrown from `origin`, tumble over once as they fly, bounce once
   * and land showing the server's roll; `onsettled` fires when both have landed.
   */
  import { untrack } from 'svelte';
  import type { Dice } from '../api/protocol';

  let {
    dice,
    seq = 0,
    size = 44,
    onsettled,
    origin = null,
  }: {
    dice: Dice | null;
    seq?: number;
    size?: number;
    /** Called with the roll's `seq` once the dice show its final faces. */
    onsettled?: (seq: number) => void;
    /** Where the dice are thrown from, e.g. the roll button. */
    origin?: HTMLElement | null;
  } = $props();

  /** Which of the 3×3 cells hold a pip, for each face. */
  const PIPS: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const FACES = [1, 2, 3, 4, 5, 6] as const;
  /** Where each face sits on the cube. Opposite faces add up to 7, like a real die. */
  const PLACE: Record<number, string> = {
    1: 'rotateY(0deg)',
    2: 'rotateY(90deg)',
    3: 'rotateX(90deg)',
    4: 'rotateX(-90deg)',
    5: 'rotateY(-90deg)',
    6: 'rotateY(180deg)',
  };
  /** The cube's [rotateX, rotateY] that turns each face toward the viewer. */
  const SHOW: Record<number, [number, number]> = {
    1: [0, 0],
    2: [0, -90],
    3: [-90, 0],
    4: [90, 0],
    5: [0, 90],
    6: [0, 180],
  };

  const DURATION = 1400;
  const STAGGER = 110;

  const restTransform = (face: number, tilt: number) =>
    `rotateZ(${tilt}deg) rotateX(${SHOW[face][0]}deg) rotateY(${SHOW[face][1]}deg)`;
  /** A random angle between -max and max degrees. */
  const wobble = (max: number) => Math.round((Math.random() * 2 - 1) * max);

  /** Offset from a die's slot to the middle of `origin`, where the throw starts. */
  function throwFrom(slot: HTMLElement | undefined, i: number): [number, number] {
    if (!origin || !slot) return [i === 0 ? -40 : -30, 0];
    const o = origin.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
    // Spread the two dice a little so they don't start on top of each other.
    const spread = (i === 0 ? -1 : 1) * Math.min(o.width / 6, 30);
    return [
      Math.round(o.left + o.width / 2 + spread - (r.left + r.width / 2)),
      Math.round(o.top + o.height / 2 - (r.top + r.height / 2)),
    ];
  }

  const slots: (HTMLElement | undefined)[] = [];
  const cubes: (HTMLElement | undefined)[] = [];
  const hops: (HTMLElement | undefined)[] = [];
  const shadows: (HTMLElement | undefined)[] = [];
  let running: Animation[] = [];
  let seenSeq: number | null = null;

  $effect(() => {
    const final = dice;
    const s = seq;
    if (!final) return;
    untrack(() => show(final, s));
  });
  $effect(() => () => running.forEach((a) => a.cancel()));

  function show(final: Dice, s: number) {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const animate = seenSeq !== null && s !== seenSeq && !reduce;
    seenSeq = s;
    running.forEach((a) => a.cancel());
    running = [];

    final.forEach((face, i) => {
      const cube = cubes[i];
      const hop = hops[i];
      const shadow = shadows[i];
      if (!cube || !hop || !shadow) return;
      // Real dice rarely land perfectly square.
      const tilt = Math.round((Math.random() * 2 - 1) * 9);
      const end = restTransform(face, tilt);
      cube.style.transform = end;
      if (!animate) return;

      const [x, y] = SHOW[face];
      // Tumble a little over a full turn on the way, slowing as it lands.
      const start = `rotateZ(${tilt - wobble(30)}deg) rotateX(${x - wobble(90) - 360}deg) rotateY(${y - wobble(60)}deg)`;
      const timing = { duration: DURATION, delay: i * STAGGER, fill: 'backwards' as const };
      // Thrown from the middle of `origin` (the roll button), or tossed in from the left.
      const [dx, dy] = throwFrom(slots[i], i);

      running.push(
        cube.animate([{ transform: start }, { transform: end }], {
          ...timing,
          easing: 'cubic-bezier(0.3, 0.5, 0.35, 1)',
        }),
      );
      // Seen from above: the die leaves the button small, grows as it rises toward us,
      // shrinks as it drops onto its spot, bounces once and settles.
      running.push(
        hop.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(0.6)`, opacity: 0, easing: 'linear' },
            {
              transform: `translate(${dx * 0.9}px, ${dy * 0.9}px) scale(0.75)`,
              opacity: 1,
              offset: 0.05,
              easing: 'cubic-bezier(0.25, 0.5, 0.6, 1)',
            },
            {
              transform: `translate(${dx * 0.45}px, ${dy * 0.45}px) scale(1.2)`,
              offset: 0.26,
              easing: 'cubic-bezier(0.4, 0.1, 0.8, 0.6)',
            },
            { transform: 'translate(0, 0) scale(1)', offset: 0.5, easing: 'ease-out' },
            { transform: 'translate(0, 0) scale(1.05)', offset: 0.64, easing: 'ease-in' },
            { transform: 'translate(0, 0) scale(1)', offset: 0.78 },
            { transform: 'translate(0, 0) scale(1)' },
          ],
          timing,
        ),
      );
      // The shadow stays on the table under the die: faint and small while it is high.
      running.push(
        shadow.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(0.5)`, opacity: 0, easing: 'linear' },
            {
              transform: `translate(${dx * 0.9}px, ${dy * 0.9}px) scale(0.6)`,
              opacity: 0.2,
              offset: 0.05,
              easing: 'cubic-bezier(0.25, 0.5, 0.6, 1)',
            },
            {
              transform: `translate(${dx * 0.45}px, ${dy * 0.45}px) scale(0.7)`,
              opacity: 0.25,
              offset: 0.26,
              easing: 'cubic-bezier(0.4, 0.1, 0.8, 0.6)',
            },
            {
              transform: 'translate(0, 0) scale(1)',
              opacity: 0.45,
              offset: 0.5,
              easing: 'ease-out',
            },
            {
              transform: 'translate(0, 0) scale(0.85)',
              opacity: 0.3,
              offset: 0.64,
              easing: 'ease-in',
            },
            { transform: 'translate(0, 0) scale(1)', opacity: 0.45, offset: 0.78 },
            { transform: 'translate(0, 0) scale(1)', opacity: 0.45 },
          ],
          timing,
        ),
      );
    });

    if (!animate || running.length === 0) {
      onsettled?.(s);
      return;
    }
    // A newer roll cancels this one, which rejects `finished`; only the latest settles.
    Promise.all(running.map((a) => a.finished)).then(
      () => onsettled?.(s),
      () => {},
    );
  }
</script>

<div
  class="flex items-center gap-2"
  aria-label={dice ? `Rolled ${dice[0]} and ${dice[1]}` : 'No roll yet'}
>
  {#each [0, 1] as i (i)}
    <div class="slot" bind:this={slots[i]} style:width="{size}px" style:height="{size}px">
      {#if dice}
        <span class="shadow" bind:this={shadows[i]}></span>
        <div class="hop" bind:this={hops[i]}>
          <div class="cube" bind:this={cubes[i]} style:--half="{size / 2}px">
            {#each FACES as face (face)}
              <div class="face" style:transform="{PLACE[face]} translateZ(var(--half))">
                {#each Array(9) as _, cell (cell)}
                  <span class="pip" class:on={PIPS[face].includes(cell)}></span>
                {/each}
              </div>
            {/each}
          </div>
        </div>
      {:else}
        <div class="empty"></div>
      {/if}
    </div>
  {/each}
</div>

<style>
  .slot {
    position: relative;
  }
  .empty {
    width: 100%;
    height: 100%;
    border-radius: 18%;
    background: rgb(255 255 255 / 0.06);
    box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.1);
  }
  /* Contact shadow on the table. */
  .shadow {
    position: absolute;
    z-index: 39;
    left: 8%;
    right: 8%;
    bottom: -5px;
    height: 8px;
    border-radius: 50%;
    background: #000;
    opacity: 0.45;
    filter: blur(2px);
  }
  .hop {
    position: absolute;
    inset: 0;
    perspective: 260px;
    z-index: 40; /* above the hand while flying over it */
  }
  .cube {
    position: relative;
    width: 100%;
    height: 100%;
    transform-style: preserve-3d;
  }
  .face {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template: repeat(3, 1fr) / repeat(3, 1fr);
    padding: 12%;
    gap: 4%;
    border-radius: 14%;
    background: #f7f5ee;
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
    backface-visibility: hidden;
  }
  .pip {
    place-self: center;
    width: 100%;
    aspect-ratio: 1;
    border-radius: 999px;
  }
  .pip.on {
    background: #111111;
  }
</style>
