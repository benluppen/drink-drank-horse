<script lang="ts">
  import { untrack } from 'svelte';
  import type { Dice } from '../api/protocol';

  let {
    dice,
    seq = 0,
    size = 44,
    onsettled,
  }: {
    dice: Dice | null;
    seq?: number;
    size?: number;
    /** Called with the roll's `seq` once the dice show its final faces. */
    onsettled?: (seq: number) => void;
  } = $props();

  const PIPS: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const rnd = () => 1 + Math.floor(Math.random() * 6);

  let faces = $state<Dice | null>(null);
  let rolling = $state(false);
  let seenSeq: number | null = null;

  // Tumble through random faces for a beat, then land on the server's roll.
  $effect(() => {
    const final = dice;
    const s = seq;
    if (!final) {
      faces = null;
      return;
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (seenSeq === null || s === seenSeq || reduce) {
      seenSeq = s;
      faces = final;
      untrack(() => onsettled?.(s));
      return;
    }
    seenSeq = s;
    rolling = true;
    let n = 0;
    const iv = setInterval(() => {
      faces = [rnd(), rnd()];
      if (++n >= 8) {
        clearInterval(iv);
        faces = final;
        rolling = false;
        onsettled?.(s);
      }
    }, 65);
    return () => {
      clearInterval(iv);
      rolling = false;
    };
  });
</script>

<div class="flex items-center gap-2" aria-label={dice ? `Rolled ${dice[0]} and ${dice[1]}` : 'No roll yet'}>
  {#each [0, 1] as i (i)}
    {@const face = faces?.[i] ?? null}
    <div
      class="die"
      class:empty={face === null}
      class:rolling
      style="width:{size}px;height:{size}px;--d:{i ? '-1' : '1'}"
    >
      {#if face !== null}
        {#each Array(9) as _, cell (cell)}
          <span class="pip" class:on={PIPS[face].includes(cell)}></span>
        {/each}
      {/if}
    </div>
  {/each}
</div>

<style>
  .die {
    display: grid;
    grid-template: repeat(3, 1fr) / repeat(3, 1fr);
    padding: 18%;
    gap: 6%;
    border-radius: 24%;
    background: linear-gradient(160deg, #ffffff, #dfe2f2);
    box-shadow:
      inset 0 -3px 0 rgb(0 0 0 / 0.12),
      0 8px 18px -8px rgb(0 0 0 / 0.7);
    transition: transform 300ms var(--ease-spring);
  }
  .die.empty {
    background: rgb(255 255 255 / 0.06);
    box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.1);
  }
  .die.rolling {
    animation: tumble 260ms linear infinite;
  }
  .pip {
    border-radius: 999px;
    place-self: center;
    width: 100%;
    aspect-ratio: 1;
  }
  .pip.on {
    background: radial-gradient(circle at 40% 35%, #3a3f5c, #0c0e1a);
  }
  @keyframes tumble {
    0% {
      transform: rotate(0deg) translateY(0);
    }
    25% {
      transform: rotate(calc(var(--d) * 12deg)) translateY(-4px);
    }
    50% {
      transform: rotate(0deg) translateY(0);
    }
    75% {
      transform: rotate(calc(var(--d) * -12deg)) translateY(-3px);
    }
    100% {
      transform: rotate(0deg) translateY(0);
    }
  }
</style>
