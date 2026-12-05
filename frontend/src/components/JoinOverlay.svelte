<script lang="ts">
  /** Full-screen QR and room code, so a friend can scan this phone to join the race. */
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import JoinQR from './JoinQR.svelte';

  let {
    open = $bindable(false),
    url,
    code,
  }: { open?: boolean; url: string; code: string } = $props();

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') open = false;
  }
</script>

<svelte:window {onkeydown} />

{#if open}
  <div
    class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-ink-950 px-8 safe-top safe-bottom"
    role="dialog"
    aria-modal="true"
    aria-label="Join this race"
    transition:fade={{ duration: 160 }}
  >
    <h2 class="font-display text-3xl font-black">Join the race</h2>
    <div transition:scale={{ start: 0.85, duration: 220, easing: cubicOut }}>
      <JoinQR {url} size={Math.min(260, window.innerWidth - 120)} class="rounded-[1.25rem]! p-4!" />
    </div>
    <div class="text-center leading-snug">
      <p class="text-sm text-ink-300">Point a phone camera here, or enter code</p>
      <p class="font-display text-4xl font-black tracking-[0.22em] text-beer-300">{code}</p>
    </div>
    <button
      type="button"
      class="btn btn-primary w-full max-w-sm text-lg"
      onclick={() => (open = false)}
    >
      Back to the race
    </button>
  </div>
{/if}
