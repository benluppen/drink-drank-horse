<script lang="ts">
  import { flip } from 'svelte/animate';
  import { scale } from 'svelte/transition';
  import { horseColor, horseNumberColor } from '../lib/rules';

  let { hand, winner = null }: { hand: number[]; winner?: number | null } = $props();

  /** One entry per card, sorted, keyed by horse + which copy it is so duplicates stay distinct. */
  const cards = $derived.by(() => {
    const seen: Record<number, number> = {};
    return [...hand]
      .sort((a, b) => a - b)
      .map((horse) => {
        const copy = seen[horse] ?? 0;
        seen[horse] = copy + 1;
        return { horse, key: `${horse}-${copy}` };
      });
  });

  const BASE_W = 40; // px, the card's natural width
  const GAP = 6; // px, matches gap-1.5
  const EDGE = 2; // px of side padding so the winner ring isn't clipped

  let scrollerWidth = $state(0);

  /**
   * When the hand fits, cards keep their natural width and sit centred.
   * When it doesn't, cards are resized slightly so the row ends on half a card:
   * the peeking card tells players they can swipe for more.
   */
  const cardWidth = $derived.by(() => {
    const w = scrollerWidth - EDGE * 2;
    if (w <= 0 || cards.length * (BASE_W + GAP) - GAP <= w) return BASE_W;
    const full = Math.max(1, Math.round(w / (BASE_W + GAP) - 0.5));
    return (w - full * GAP) / (full + 0.5);
  });
</script>

{#if cards.length === 0}
  <p class="py-2 text-center text-sm text-ink-400">
    No cards left — you're just here for the vibes
  </p>
{:else}
  <div
    class="hand overflow-x-auto py-1"
    style="padding-inline:{EDGE}px"
    bind:clientWidth={scrollerWidth}
  >
    <ul class="mx-auto flex w-max gap-1.5" aria-label="Your cards" style="--w:{cardWidth}px">
      {#each cards as c (c.key)}
        <li
          class="card-chip"
          class:winner={winner === c.horse}
          style="--c:{horseColor(c.horse)};--n:{horseNumberColor(c.horse)}"
          animate:flip={{ duration: 250 }}
          out:scale={{ duration: 250, start: 0.6 }}
          aria-label="horse {c.horse}"
        >
          <span class="num">{c.horse}</span>
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .hand {
    scroll-snap-type: x proximity;
    scroll-padding-inline: 2px;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
  }
  .hand::-webkit-scrollbar {
    display: none;
  }
  .card-chip {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    scroll-snap-align: start;
    width: var(--w);
    height: calc(var(--w) * 1.3);
    /* A saddle cloth: the horse's colour, its number, and a white trim band. */
    border-radius: 0.35rem 0.35rem 0.75rem 0.75rem;
    background:
      linear-gradient(var(--color-rail), var(--color-rail)) 0 calc(100% - 7px) / 100% 2px no-repeat,
      var(--c);
    box-shadow: 0 0 0 1px rgb(247 245 238 / 0.4);
  }
  .card-chip.winner {
    box-shadow: 0 0 0 2px var(--color-beer-300);
  }
  .num {
    margin-top: -6px;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 1.25rem;
    color: var(--n);
  }
</style>
