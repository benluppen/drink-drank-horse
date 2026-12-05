<script lang="ts">
  import HowToPlay from '../components/HowToPlay.svelte';
  import Icon from '../components/Icon.svelte';
  import JoinQR from '../components/JoinQR.svelte';
  import PlayerList from '../components/PlayerList.svelte';
  import RoomCode from '../components/RoomCode.svelte';
  import ShareButton from '../components/ShareButton.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { inviteUrl, publicOrigin } from '../config';
  import { MAX_PLAYERS, MIN_PLAYERS } from '../lib/rules';
  import { game } from '../store/game.svelte';

  const room = $derived(game.room!);
  const url = $derived(inviteUrl(room.code));
  const count = $derived(room.players.length);
  const canStart = $derived(count >= MIN_PLAYERS);
  const hostLabel = publicOrigin().replace(/^https?:\/\//, '');

  let showRules = $state(false);
</script>

<main class="safe-x safe-top mx-auto flex min-h-dvh max-w-md flex-col pb-44">
  <header class="flex items-center justify-between py-1">
    <button type="button" class="btn-icon" onclick={() => game.leave()} aria-label="Leave room">
      <Icon name="back" />
    </button>
    <span class="chip">Lobby</span>
    <button type="button" class="btn-icon" onclick={() => (showRules = true)} aria-label="How to play">
      <Icon name="help" />
    </button>
  </header>

  <section class="card mt-3 p-5 text-center">
    <div class="label">Room code</div>
    <RoomCode code={room.code} />
    <div class="mt-6 flex justify-center">
      <JoinQR {url} size={176} />
    </div>
    <p class="mt-4 text-sm text-ink-400">
      Scan to join, or enter the code at <span class="font-semibold text-ink-200">{hostLabel}</span>
    </p>
    <ShareButton {url} code={room.code} class="btn btn-secondary mt-4 w-full" />
  </section>

  <section class="card mt-4 p-3">
    <div class="flex items-baseline justify-between px-2 pt-1 pb-2">
      <h2 class="font-display text-lg font-bold">Players</h2>
      <span class="text-sm text-ink-400 tabular-nums">{count}/{MAX_PLAYERS}</span>
    </div>
    <PlayerList
      players={room.players}
      youId={game.youId}
      canKick={game.isHost}
      onkick={(id) => game.kick(id)}
    />
    {#if count < MIN_PLAYERS}
      <p class="px-2 pt-2 pb-1 text-sm text-ink-400">Waiting for at least one more player…</p>
    {/if}
  </section>

  {#if game.transportKind === 'mock' && !game.isHost}
    <p class="mt-4 text-center text-xs text-ink-500">Demo: the bot host starts in a few seconds.</p>
  {/if}
</main>

<div
  class="safe-x safe-bottom fixed inset-x-0 bottom-0 bg-gradient-to-t from-ink-950 via-ink-950/95 to-transparent pt-10"
>
  <div class="mx-auto max-w-md">
    {#if game.isHost}
      <button
        type="button"
        class="btn btn-primary h-16 w-full text-lg"
        disabled={!canStart || game.busy === 'start'}
        onclick={() => game.startGame()}
      >
        {#if game.busy === 'start'}<span class="spinner"></span> Dealing…{:else}Start the race 🏁{/if}
      </button>
      <p class="mt-2 text-center text-xs text-ink-400">
        {canStart ? `${count} players ready · late arrivals can join mid-game` : 'Need at least 2 players'}
      </p>
    {:else}
      <div class="card flex h-16 items-center justify-center gap-3 text-ink-300">
        <span class="spinner text-beer-400"></span>
        Waiting for <b class="text-ink-100">{game.host?.name ?? 'the host'}</b> to start…
      </div>
    {/if}
  </div>
</div>

<Sheet bind:open={showRules} title="How to play">
  <HowToPlay />
</Sheet>
