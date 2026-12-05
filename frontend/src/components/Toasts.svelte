<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fly, fade } from 'svelte/transition';
  import { toasts, type ToastTone } from '../store/toasts.svelte';

  const toneClass: Record<ToastTone, string> = {
    info: 'bg-ink-700/90 text-ink-100 border-white/10',
    drink: 'bg-beer-400/95 text-ink-950 border-beer-200/40',
    you: 'bg-berry-500/95 text-white border-berry-300/40 text-base',
    good: 'bg-mint-400/95 text-ink-950 border-mint-300/40',
    warn: 'bg-ink-700/95 text-beer-200 border-beer-400/30',
  };
</script>

<div
  class="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 px-4"
  style="padding-top: max(0.75rem, env(safe-area-inset-top))"
  aria-live="polite"
  role="status"
>
  {#each toasts.items as t (t.id)}
    <button
      type="button"
      class="pointer-events-auto max-w-sm rounded-2xl border px-4 py-2.5 text-center text-sm font-semibold shadow-xl shadow-black/40 backdrop-blur-md {toneClass[
        t.tone
      ]}"
      in:fly={{ y: -16, duration: 220 }}
      out:fade={{ duration: 160 }}
      animate:flip={{ duration: 200 }}
      onclick={() => toasts.dismiss(t.id)}
    >
      {t.text}
    </button>
  {/each}
</div>
