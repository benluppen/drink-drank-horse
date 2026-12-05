<script lang="ts">
  import { TURN_MS } from '../lib/rules';

  let {
    deadline,
    total = TURN_MS,
    size = 48,
    highlight = false,
  }: { deadline: number | null; total?: number; size?: number; highlight?: boolean } = $props();

  let now = $state(Date.now());

  $effect(() => {
    if (!deadline) return;
    now = Date.now();
    const iv = setInterval(() => (now = Date.now()), 250);
    return () => clearInterval(iv);
  });

  const left = $derived(deadline ? Math.max(0, deadline - now) : 0);
  const secs = $derived(Math.ceil(left / 1000));
  const frac = $derived(Math.min(1, left / total));
  const r = 20;
  const C = 2 * Math.PI * r;
  const urgent = $derived(deadline !== null && secs <= 10);
</script>

<div
  class="relative grid shrink-0 place-items-center"
  style="width:{size}px;height:{size}px"
  role="timer"
  aria-label="{secs} seconds left"
>
  <svg viewBox="0 0 48 48" class="absolute inset-0 -rotate-90" width={size} height={size}>
    <circle cx="24" cy="24" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" stroke-width="4" />
    {#if deadline}
      <circle
        cx="24"
        cy="24"
        {r}
        fill="none"
        stroke-width="4"
        stroke-linecap="round"
        stroke={urgent ? 'var(--color-berry-400)' : highlight ? 'var(--color-beer-400)' : 'var(--color-ink-300)'}
        stroke-dasharray={C}
        stroke-dashoffset={C * (1 - frac)}
        style="transition: stroke-dashoffset 250ms linear, stroke 300ms"
      />
    {/if}
  </svg>
  <span
    class="font-display text-sm font-bold tabular-nums {urgent ? 'text-berry-300' : 'text-ink-100'}"
  >
    {deadline ? secs : '–'}
  </span>
</div>
