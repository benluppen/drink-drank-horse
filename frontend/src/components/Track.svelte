<script lang="ts">
  import { HORSES, MAX_STEPS, STEPS, horseColor, scratchPenalty } from '../lib/rules';

  let {
    positions,
    scratches,
    winner = null,
    myCounts,
    lastMoved = null,
  }: {
    positions: Record<number, number>;
    scratches: number[];
    winner?: number | null;
    myCounts: Map<number, number>;
    lastMoved?: { horse: number; seq: number } | null;
  } = $props();
</script>

<div class="flex h-full flex-col" role="img" aria-label="Race track">
  <!-- Lanes: heights follow each horse's track length, so the board reads as a pyramid. -->
  <div class="flex min-h-0 flex-1 items-end gap-[3px] min-[400px]:gap-1.5">
    {#each HORSES as h (h)}
      {@const steps = STEPS[h]}
      {@const pos = Math.min(positions[h] ?? 0, steps)}
      {@const pen = scratchPenalty(scratches, h)}
      {@const frac = pos / steps}
      <div class="flex h-full min-w-0 flex-1 flex-col justify-end">
        <div
          class="lane"
          class:scratched={pen !== null}
          class:won={winner === h}
          class:lost={winner !== null && winner !== h}
          style="--c:{horseColor(h)};--steps:{steps};--frac:{frac};height:{(steps / MAX_STEPS) * 100}%"
        >
          <div class="finish"></div>
          <div class="fill"></div>
          {#if pen !== null}
            <span class="badge" title="Scratched — {pen} sip penalty">{pen}</span>
          {:else}
            {#if lastMoved?.horse === h}
              {#key lastMoved.seq}
                <span class="ping"></span>
              {/key}
            {/if}
            <span class="token">{winner === h ? '👑' : ''}</span>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  <!-- Labels + your stake in each horse -->
  <div class="mt-1.5 flex gap-[3px] min-[400px]:gap-1.5">
    {#each HORSES as h (h)}
      {@const mine = myCounts.get(h) ?? 0}
      {@const pen = scratchPenalty(scratches, h)}
      <div class="flex min-w-0 flex-1 flex-col items-center gap-0.5">
        <span
          class="horse-label"
          class:mine={mine > 0 && pen === null}
          class:dead={pen !== null}
          style="--c:{horseColor(h)}"
        >
          {h}
        </span>
        <span class="h-3 text-[10px] leading-3 font-bold text-ink-200 tabular-nums">
          {mine > 0 && pen === null ? `×${mine}` : ''}
        </span>
      </div>
    {/each}
  </div>
</div>

<style>
  .lane {
    position: relative;
    width: 100%;
    container-type: inline-size;
    border-radius: 10px 10px 6px 6px;
    background:
      repeating-linear-gradient(
        to top,
        transparent 0,
        transparent calc(100% / var(--steps) - 1px),
        rgb(255 255 255 / 0.07) calc(100% / var(--steps) - 1px),
        rgb(255 255 255 / 0.07) calc(100% / var(--steps))
      ),
      color-mix(in oklab, var(--c) 9%, var(--color-ink-850));
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--c) 18%, transparent);
    transition:
      opacity 400ms,
      filter 400ms;
    --tok: min(calc(100cqi - 4px), 1.625rem);
  }
  .finish {
    position: absolute;
    inset: 0 0 auto 0;
    height: 5px;
    border-radius: 10px 10px 0 0;
    background: repeating-linear-gradient(90deg, #fff 0 4px, #0c0e1a 4px 8px);
    opacity: 0.5;
  }
  .fill {
    position: absolute;
    inset: auto 0 0 0;
    border-radius: 0 0 6px 6px;
    height: calc(var(--frac) * (100% - var(--tok)) + var(--tok) / 2);
    background: linear-gradient(
      to top,
      color-mix(in oklab, var(--c) 8%, transparent),
      color-mix(in oklab, var(--c) 38%, transparent)
    );
    transition: height 550ms var(--ease-spring);
  }
  .token {
    position: absolute;
    left: 50%;
    bottom: calc(var(--frac) * (100% - var(--tok)));
    width: var(--tok);
    height: var(--tok);
    translate: -50% 0;
    display: grid;
    place-items: center;
    font-size: calc(var(--tok) * 0.55);
    border-radius: 999px;
    background: radial-gradient(circle at 35% 30%, color-mix(in oklab, var(--c) 55%, white), var(--c));
    box-shadow:
      0 0 0 2px var(--color-ink-950),
      0 4px 14px -2px color-mix(in oklab, var(--c) 70%, transparent);
    transition: bottom 550ms var(--ease-spring);
    z-index: 2;
  }
  .ping {
    position: absolute;
    left: 50%;
    bottom: calc(var(--frac) * (100% - var(--tok)));
    width: var(--tok);
    height: var(--tok);
    translate: -50% 0;
    border-radius: 999px;
    background: var(--c);
    animation: ping 700ms ease-out forwards;
    z-index: 1;
  }
  @keyframes ping {
    from {
      transform: scale(1);
      opacity: 0.8;
    }
    to {
      transform: scale(2.4);
      opacity: 0;
    }
  }
  .badge {
    position: absolute;
    left: 50%;
    top: 10px;
    translate: -50% 0;
    display: grid;
    place-items: center;
    width: min(calc(100cqi - 4px), 1.375rem);
    aspect-ratio: 1;
    border-radius: 999px;
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.75rem;
    color: var(--color-ink-950);
    background: var(--color-beer-400);
    animation: pop-in 300ms var(--ease-spring);
  }
  .scratched {
    background: repeating-linear-gradient(
        -45deg,
        rgb(255 255 255 / 0.03) 0 6px,
        transparent 6px 12px
      ),
      var(--color-ink-850);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.05);
  }
  .scratched .finish {
    opacity: 0.12;
  }
  .won {
    box-shadow:
      inset 0 0 0 1.5px var(--c),
      0 0 32px -4px var(--c);
  }
  .lost {
    opacity: 0.45;
  }

  .horse-label {
    display: grid;
    place-items: center;
    width: 100%;
    max-width: 1.875rem;
    height: 1.5rem;
    border-radius: 8px;
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.8125rem;
    color: var(--c);
    background: color-mix(in oklab, var(--c) 12%, transparent);
    transition: all 200ms;
  }
  .horse-label.mine {
    color: var(--color-ink-950);
    background: var(--c);
    box-shadow: 0 4px 12px -4px var(--c);
  }
  .horse-label.dead {
    color: var(--color-ink-500);
    background: transparent;
    text-decoration: line-through;
  }
</style>
