<script lang="ts">
  import { untrack } from 'svelte';
  import { gaitFor, type Gait } from '../lib/gallop';
  import { HORSES, STEPS, horseColor, horseNumberColor, scratchPenalty } from '../lib/rules';
  import Horse from './Horse.svelte';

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

  // Measured sizes: one step is a different distance in every lane, and the gallop is
  // matched to it (see lib/gallop.ts), so it needs the real lane and horse sizes.
  let laneHeight = $state(0);
  let horseWidth = $state(0);
  let horseHeight = $state(0);
  const gaits = $derived(
    Object.fromEntries(
      HORSES.map((h) => [h, gaitFor((laneHeight - horseHeight) / STEPS[h], horseWidth)]),
    ) as Record<number, Gait>,
  );

  // Gallop only while a horse is moving: once per new `lastMoved`, for that move's length.
  let galloping = $state<number | null>(null);
  let handledSeq = untrack(() => lastMoved?.seq ?? null);
  let gallopTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const move = lastMoved;
    if (!move || move.seq === handledSeq) return;
    handledSeq = move.seq;
    untrack(() => {
      galloping = move.horse;
      clearTimeout(gallopTimer);
      gallopTimer = setTimeout(() => (galloping = null), gaits[move.horse]?.ms ?? 600);
    });
  });
  $effect(() => () => clearTimeout(gallopTimer));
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
      {@const gait = gaits[h]}
      <div class="flex h-full min-w-0 flex-1 flex-col">
        <div
          class="lane"
          class:scratched={pen !== null}
          class:won={winner === h}
          class:lost={winner !== null && winner !== h}
          bind:clientHeight={laneHeight}
          style:--c={horseColor(h)}
          style:--n={horseNumberColor(h)}
          style:--frac={frac}
          style:--move="{gait.ms}ms"
          style:--stride="{gait.strideMs}ms"
          style:--reach="{gait.reach}px"
          aria-label={pen === null
            ? `Horse ${h}: ${steps - pos} more ${steps - pos === 1 ? 'roll' : 'rolls'} to win`
            : `Horse ${h}: scratched`}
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
            <div
              class="rider"
              class:galloping={galloping === h}
              bind:clientWidth={horseWidth}
              bind:clientHeight={horseHeight}
            >
              {#if galloping === h}
                <span class="dust" style="--dx:-6px"></span>
                <span class="dust" style="--dx:6px;animation-delay:calc(var(--stride) * -0.33)"
                ></span>
                <span class="dust" style="--dx:0px;animation-delay:calc(var(--stride) * -0.66)"
                ></span>
              {/if}
              <Horse horse={h} galloping={galloping === h} />
            </div>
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
        <span class="cloth stall-cloth" style="--c:{horseColor(h)};--n:{horseNumberColor(h)}"
          >{h}</span
        >
      </div>
    {/each}
  </div>
  <div class="mt-1 flex gap-[2px] px-[2px] min-[400px]:gap-1">
    {#each HORSES as h (h)}
      {@const mine = myCounts.get(h) ?? 0}
      {@const pen = scratchPenalty(scratches, h)}
      <span
        class="h-3 min-w-0 flex-1 text-center text-[10px] leading-3 font-bold text-beer-300 tabular-nums"
      >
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
    /* Flat turf between white rails. */
    background: #2a703c;
    box-shadow:
      inset 1.5px 0 0 rgb(247 245 238 / 0.75),
      inset -1.5px 0 0 rgb(247 245 238 / 0.75);
    transition:
      opacity 400ms,
      filter 400ms;
    /* The horse token: as wide as the lane allows, 7:3 tall (see Horse.svelte). */
    --tok: min(calc(100cqi - 3px), 1.625rem);
    --tokh: calc(var(--tok) * 7 / 3);
  }
  .finish {
    position: absolute;
    inset: 0 0 auto 0;
    height: 6px;
    border-radius: 3px 3px 0 0;
    z-index: 1;
  }
  /* The ground the horse has covered, tinted with its cloth. */
  .trail {
    position: absolute;
    inset: auto 1.5px 0 1.5px;
    height: calc(var(--frac) * (100% - var(--tokh)) + var(--tokh) / 2);
    background: color-mix(in oklab, var(--c) 22%, transparent);
    transition: height var(--move) linear;
  }
  /* One dot per roll still needed, centred where the horse will stand after that roll. */
  .dot {
    --d: clamp(4px, calc(var(--tok) * 0.28), 7px);
    position: absolute;
    left: 50%;
    bottom: calc(var(--at) * (100% - var(--tokh)) + var(--tokh) / 2 - var(--d) / 2);
    width: var(--d);
    height: var(--d);
    translate: -50% 0;
    border-radius: 999px;
    background: rgb(247 245 238 / 0.85);
    transition:
      opacity 300ms,
      scale 300ms;
  }
  .dot.passed {
    opacity: 0;
    scale: 0.3;
  }
  /* The horse. It moves at a constant speed so its hooves can stay planted (lib/gallop.ts). */
  .rider {
    position: absolute;
    left: 50%;
    bottom: calc(var(--frac) * (100% - var(--tokh)));
    width: var(--tok);
    height: var(--tokh);
    translate: -50% 0;
    transition: bottom var(--move) linear;
    z-index: 2;
  }
  /* Turf kicked up once per stride, behind the horse. */
  .dust {
    position: absolute;
    left: 50%;
    bottom: -4px;
    width: 7px;
    height: 7px;
    margin-left: -3.5px;
    border-radius: 999px;
    background: rgb(120 85 50 / 0.75);
    animation: dust var(--stride) ease-out infinite;
  }
  @keyframes dust {
    from {
      transform: translate(0, 0) scale(0.6);
      opacity: 0.9;
    }
    to {
      transform: translate(var(--dx), 14px) scale(1.8);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .rider,
    .trail {
      transition-duration: 0ms;
    }
    .dust {
      display: none;
    }
  }

  /* Scratched: the lane is churned dirt with the horse's penalty posted. */
  .scratched {
    background: var(--color-dirt);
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
    background: var(--color-beer-400);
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
      inset -2px 0 0 var(--color-beer-300);
  }
  .won .rider {
    filter: drop-shadow(0 0 4px var(--color-beer-300));
  }
  .lost {
    opacity: 0.4;
    filter: saturate(0.5);
  }

  /* Starting gate: a steel bar with a stall per horse. */
  .gate {
    border-radius: 6px;
    background: #3a423f;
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
    box-shadow: none;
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
