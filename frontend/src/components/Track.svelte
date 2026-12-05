<script lang="ts">
  import { HORSES, STEPS, horseColor, horseNumberColor, scratchPenalty } from '../lib/rules';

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
  <!-- Lanes: every lane is the same length, finish at the top. Horses need different numbers of
       rolls to get there, so each lane shows one dot per roll still needed, spaced evenly. -->
  <div class="flex min-h-0 flex-1 gap-[2px] min-[400px]:gap-1">
    {#each HORSES as h (h)}
      {@const steps = STEPS[h]}
      {@const pos = Math.min(positions[h] ?? 0, steps)}
      {@const pen = scratchPenalty(scratches, h)}
      {@const frac = pos / steps}
      <div class="flex h-full min-w-0 flex-1 flex-col">
        <div
          class="lane"
          class:scratched={pen !== null}
          class:won={winner === h}
          class:lost={winner !== null && winner !== h}
          style="--c:{horseColor(h)};--n:{horseNumberColor(h)};--frac:{frac}"
          aria-label={pen === null ? `Horse ${h}: ${steps - pos} more ${steps - pos === 1 ? 'roll' : 'rolls'} to win` : `Horse ${h}: scratched`}
        >
          <div class="finish checkered"></div>
          {#if pen !== null}
            <span class="badge" title="Scratched — {pen} sip penalty">{pen}</span>
            <span class="scr">SCR</span>
          {:else}
            <div class="trail"></div>
            {#each { length: steps } as _, i (i)}
              <span class="dot" class:passed={i + 1 <= pos} style="--at:{(i + 1) / steps}"></span>
            {/each}
            {#if lastMoved?.horse === h}
              {#key lastMoved.seq}
                <span class="ping"></span>
              {/key}
            {/if}
            <span class="token cloth">{h}</span>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  <!-- Starting gate: one stall per horse, then how many of its cards you hold. -->
  <div class="gate mt-1 flex gap-[2px] px-[2px] py-1 min-[400px]:gap-1">
    {#each HORSES as h (h)}
      {@const pen = scratchPenalty(scratches, h)}
      {@const mine = myCounts.get(h) ?? 0}
      <div class="stall" class:mine={mine > 0 && pen === null} class:dead={pen !== null}>
        <span class="cloth stall-cloth" style="--c:{horseColor(h)};--n:{horseNumberColor(h)}">{h}</span>
      </div>
    {/each}
  </div>
  <div class="mt-1 flex gap-[2px] px-[2px] min-[400px]:gap-1">
    {#each HORSES as h (h)}
      {@const mine = myCounts.get(h) ?? 0}
      {@const pen = scratchPenalty(scratches, h)}
      <span class="h-3 min-w-0 flex-1 text-center text-[10px] leading-3 font-bold text-beer-300 tabular-nums">
        {mine > 0 && pen === null ? `×${mine}` : ''}
      </span>
    {/each}
  </div>
</div>

<style>
  .lane {
    position: relative;
    width: 100%;
    height: 100%;
    container-type: inline-size;
    border-radius: 3px 3px 0 0;
    /* Turf between white rails, darker toward the start. */
    background: linear-gradient(to top, #24653a, #2e7a3f);
    box-shadow:
      inset 1.5px 0 0 rgb(247 245 238 / 0.75),
      inset -1.5px 0 0 rgb(247 245 238 / 0.75),
      inset 0 -6px 10px -6px rgb(0 0 0 / 0.5);
    transition:
      opacity 400ms,
      filter 400ms;
    --tok: min(calc(100cqi - 3px), 1.625rem);
  }
  .finish {
    position: absolute;
    inset: 0 0 auto 0;
    height: 6px;
    border-radius: 3px 3px 0 0;
    z-index: 1;
  }
  /* Hoof-churned turf behind the horse, tinted with its cloth. */
  .trail {
    position: absolute;
    inset: auto 1.5px 0 1.5px;
    height: calc(var(--frac) * (100% - var(--tok)) + var(--tok) / 2);
    background:
      repeating-linear-gradient(to top, rgb(40 25 10 / 0.28) 0 3px, transparent 3px 7px),
      linear-gradient(to top, transparent, color-mix(in oklab, var(--c) 30%, transparent));
    transition: height 550ms var(--ease-spring);
  }
  /* One dot per roll still needed, centred where the horse will stand after that roll. */
  .dot {
    --d: clamp(4px, calc(var(--tok) * 0.28), 7px);
    position: absolute;
    left: 50%;
    bottom: calc(var(--at) * (100% - var(--tok)) + var(--tok) / 2 - var(--d) / 2);
    width: var(--d);
    height: var(--d);
    translate: -50% 0;
    border-radius: 999px;
    background: rgb(247 245 238 / 0.85);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.4);
    transition:
      opacity 300ms,
      scale 300ms;
  }
  .dot.passed {
    opacity: 0;
    scale: 0.3;
  }
  .token {
    position: absolute;
    left: 50%;
    bottom: calc(var(--frac) * (100% - var(--tok)));
    width: var(--tok);
    height: var(--tok);
    translate: -50% 0;
    font-size: calc(var(--tok) * 0.56);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / 0.3),
      0 0 0 1.5px rgb(247 245 238 / 0.9),
      0 5px 10px -3px rgb(0 0 0 / 0.7);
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
    border-radius: 0.3em;
    background: var(--color-rail);
    animation: ping 700ms ease-out forwards;
    z-index: 1;
  }
  @keyframes ping {
    from {
      transform: scale(1);
      opacity: 0.7;
    }
    to {
      transform: scale(2.4);
      opacity: 0;
    }
  }

  /* Scratched: the lane is churned dirt with the horse's penalty posted. */
  .scratched {
    background:
      radial-gradient(circle at 30% 20%, rgb(0 0 0 / 0.18) 0 1.5px, transparent 2px) 0 0 / 9px 11px,
      radial-gradient(circle at 70% 60%, rgb(255 255 255 / 0.07) 0 1px, transparent 1.5px) 0 0 / 7px 9px,
      var(--color-dirt);
  }
  .scratched .finish {
    opacity: 0.25;
  }
  .badge {
    position: absolute;
    left: 50%;
    top: 12px;
    translate: -50% 0;
    display: grid;
    place-items: center;
    width: min(calc(100cqi - 4px), 1.375rem);
    aspect-ratio: 1;
    border-radius: 999px;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 0.75rem;
    color: var(--color-ink-950);
    background: radial-gradient(circle at 35% 30%, var(--color-beer-200), var(--color-beer-500));
    box-shadow: 0 0 0 1px var(--color-beer-600);
    animation: pop-in 300ms var(--ease-spring);
  }
  .scr {
    position: absolute;
    left: 50%;
    top: calc(12px + min(calc(100cqi - 4px), 1.375rem) + 4px);
    translate: -50% 0;
    font-size: 8px;
    font-weight: 800;
    letter-spacing: 0.05em;
    color: rgb(247 245 238 / 0.7);
  }

  .won {
    box-shadow:
      inset 2px 0 0 var(--color-beer-300),
      inset -2px 0 0 var(--color-beer-300),
      0 0 28px -2px var(--color-beer-400);
  }
  .won .token {
    box-shadow:
      0 0 0 2px var(--color-beer-300),
      0 0 18px 2px var(--color-beer-400);
  }
  .lost {
    opacity: 0.4;
    filter: saturate(0.5);
  }

  /* Starting gate: a steel bar with a stall per horse. */
  .gate {
    border-radius: 6px;
    background: linear-gradient(180deg, #4a5350, #2a302e);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.25),
      inset 0 -1px 0 rgb(0 0 0 / 0.4),
      0 4px 10px -4px rgb(0 0 0 / 0.6);
  }
  .stall {
    display: grid;
    min-width: 0;
    flex: 1;
    place-items: center;
    padding: 2px 0;
    border-radius: 3px;
    transition: all 200ms;
  }
  .stall-cloth {
    width: 100%;
    max-width: 1.5rem;
    height: 1.375rem;
    font-size: 0.75rem;
    box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.3);
  }
  .stall.mine {
    background: rgb(220 181 87 / 0.25);
    box-shadow: inset 0 0 0 1.5px var(--color-beer-300);
  }
  .stall.dead .stall-cloth {
    opacity: 0.3;
    text-decoration: line-through;
  }
</style>
