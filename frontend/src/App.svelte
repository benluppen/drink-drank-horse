<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import ConnectionBanner from './components/ConnectionBanner.svelte';
  import Toasts from './components/Toasts.svelte';
  import Game from './screens/Game.svelte';
  import Home from './screens/Home.svelte';
  import Lobby from './screens/Lobby.svelte';
  import Results from './screens/Results.svelte';
  import { game } from './store/game.svelte';

  onMount(() => {
    game.init();
  });
</script>

<div class="app-backdrop"></div>
<ConnectionBanner />

{#key game.screen}
  <div in:fade={{ duration: 220 }}>
    {#if game.screen === 'boot'}
      <main class="safe-x grid min-h-dvh place-items-center text-center">
        <div>
          <div class="mx-auto text-6xl" style="animation: float 2.4s ease-in-out infinite">🐎</div>
          <p class="mt-6 flex items-center justify-center gap-2 text-ink-300">
            <span class="spinner text-beer-400"></span> Rejoining your game…
          </p>
          <button type="button" class="btn btn-ghost mt-6 text-sm" onclick={() => game.leave()}>
            Start fresh instead
          </button>
        </div>
      </main>
    {:else if game.screen === 'home'}
      <Home />
    {:else if game.screen === 'lobby'}
      <Lobby />
    {:else if game.screen === 'game'}
      <Game />
    {:else}
      <Results />
    {/if}
  </div>
{/key}

<Toasts />
