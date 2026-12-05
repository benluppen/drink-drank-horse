<script lang="ts">
  import { flip } from 'svelte/animate';
  import { scale } from 'svelte/transition';
  import { countCards, horseColor, horseNumberColor } from '../lib/rules';

  let { hand, winner = null }: { hand: number[]; winner?: number | null } = $props();

  const groups = $derived(countCards(hand));
</script>

{#if groups.length === 0}
  <p class="py-2 text-center text-sm text-ink-400">
    No cards left — you're just here for the vibes 🍹
  </p>
{:else}
  <ul class="hand no-scrollbar flex gap-1.5 overflow-x-auto py-1" aria-label="Your cards">
    {#each groups as g (g.horse)}
      <li
        class="card-chip"
        class:winner={winner === g.horse}
        style="--c:{horseColor(g.horse)};--n:{horseNumberColor(g.horse)}"
        animate:flip={{ duration: 250 }}
        out:scale={{ duration: 250, start: 0.6 }}
        aria-label="{g.count} × horse {g.horse}"
      >
        <span class="num">{g.horse}</span>
        {#if g.count > 1}
          <span class="count">×{g.count}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .hand {
    mask-image: linear-gradient(90deg, #000 calc(100% - 20px), transparent);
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
    width: 2.5rem;
    height: 3.25rem;
    /* A saddle cloth: the horse's colour, its number, and a white trim band. */
    border-radius: 0.35rem 0.35rem 0.75rem 0.75rem;
    background:
      linear-gradient(var(--color-rail), var(--color-rail)) 0 calc(100% - 7px) / 100% 2px no-repeat,
      var(--c);
    box-shadow:
      inset 0 0 0 1px rgb(0 0 0 / 0.3),
      0 0 0 1px rgb(247 245 238 / 0.4),
      0 6px 12px -6px rgb(0 0 0 / 0.8);
  }
  .card-chip.winner {
    box-shadow:
      0 0 0 2px var(--color-beer-300),
      0 0 20px 0 var(--color-beer-400);
  }
  .num {
    margin-top: -6px;
    font-family: var(--font-display);
    font-weight: 900;
    font-size: 1.25rem;
    color: var(--n);
  }
  .count {
    position: absolute;
    right: -4px;
    top: -6px;
    min-width: 1.25rem;
    padding: 0 0.25rem;
    border-radius: 999px;
    font-size: 0.6875rem;
    font-weight: 800;
    line-height: 1.25rem;
    text-align: center;
    color: var(--color-ink-950);
    background: var(--color-beer-300);
    box-shadow: 0 0 0 2px var(--color-ink-900);
  }
</style>
