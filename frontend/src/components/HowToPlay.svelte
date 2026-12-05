<script lang="ts">
  import { HORSES, STEPS, horseColor, horseNumberColor } from '../lib/rules';
</script>

<div class="space-y-4 text-sm leading-relaxed text-ink-200">
  <ol class="space-y-3">
    <li class="flex gap-3">
      <span class="step">1</span>
      <span><b class="text-ink-100">Deal.</b> Every card (2–12, four of each) is dealt out. Your cards are the horses you're backing.</span>
    </li>
    <li class="flex gap-3">
      <span class="step">2</span>
      <span>
        <b class="text-ink-100">Scratch.</b> Take turns rolling two dice. The first four different totals are scratched at
        <b class="text-beer-300">1, 2, 3 and 4 sips</b>. Holding a scratched horse? Drink the penalty for each card — and it goes in the pot.
      </span>
    </li>
    <li class="flex gap-3">
      <span class="step">3</span>
      <span>
        <b class="text-ink-100">Race.</b> Each roll moves that horse one step. Roll a scratched horse and you drink its penalty (into the pot again).
      </span>
    </li>
    <li class="flex gap-3">
      <span class="step">4</span>
      <span>
        <b class="text-ink-100">Payout.</b> First horse to the finish wins. Whoever holds its cards splits the pot and
        <b class="text-mint-300">hands out</b> those sips.
      </span>
    </li>
  </ol>

  <div>
    <div class="label">Steps to finish</div>
    <div class="flex gap-1">
      {#each HORSES as h (h)}
        <div class="flex flex-1 flex-col items-center rounded-lg bg-white/[0.04] py-1.5">
          <span class="cloth size-5 text-[11px]" style="--c:{horseColor(h)};--n:{horseNumberColor(h)}">{h}</span>
          <span class="text-[11px] text-ink-400 tabular-nums">{STEPS[h]}</span>
        </div>
      {/each}
    </div>
  </div>

  <p class="text-xs text-ink-400">
    You get 60 seconds to roll before your turn is skipped. Late arrivals can jump in mid-game. Water counts as a sip — play nice.
  </p>
</div>

<style>
  .step {
    display: grid;
    place-items: center;
    flex: none;
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 999px;
    font-family: var(--font-display);
    font-weight: 800;
    font-size: 0.75rem;
    color: var(--color-ink-950);
    background: var(--color-beer-400);
  }
</style>
