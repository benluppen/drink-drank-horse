<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import Icon from './Icon.svelte';

  let {
    open = $bindable(false),
    title,
    children,
  }: { open?: boolean; title: string; children: Snippet } = $props();

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:window {onkeydown} />

{#if open}
  <div class="fixed inset-0 z-40 flex items-end justify-center">
    <button
      type="button"
      class="absolute inset-0 bg-black/60 backdrop-blur-sm"
      aria-label="Close"
      transition:fade={{ duration: 180 }}
      onclick={() => (open = false)}
    ></button>
    <div
      class="relative max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-ink-850 safe-x safe-bottom pt-2"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      transition:fly={{ y: 320, duration: 280, easing: cubicOut }}
    >
      <div class="mx-auto mb-2 h-1.5 w-10 rounded-full bg-white/15"></div>
      <div class="mb-3 flex items-center justify-between">
        <h2 class="font-display text-xl font-bold">{title}</h2>
        <button type="button" class="btn-icon" onclick={() => (open = false)} aria-label="Close">
          <Icon name="x" />
        </button>
      </div>
      {@render children()}
    </div>
  </div>
{/if}
