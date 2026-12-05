<script lang="ts">
  import { slide } from 'svelte/transition';
  import { game } from '../store/game.svelte';
  import Icon from './Icon.svelte';

  // Only bother the player once they're in a room, and give a blip a moment to heal.
  let show = $state(false);
  $effect(() => {
    const down = !!game.room && game.status !== 'open';
    if (!down) {
      show = false;
      return;
    }
    const t = setTimeout(() => (show = true), 800);
    return () => clearTimeout(t);
  });
</script>

{#if show}
  <div
    transition:slide={{ duration: 200 }}
    class="fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-2 bg-beer-500 px-4 pb-2 text-sm font-semibold text-ink-950"
    style="padding-top: max(0.5rem, env(safe-area-inset-top))"
    role="alert"
  >
    {#if game.status === 'closed'}
      <Icon name="offline" size={16} /> Disconnected
    {:else}
      <span class="spinner size-3.5"></span> Reconnecting…
    {/if}
  </div>
{/if}
