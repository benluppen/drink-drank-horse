<script lang="ts">
  import { fly, scale } from 'svelte/transition';
  import { backOut } from 'svelte/easing';
  import Avatar from '../components/Avatar.svelte';
  import Icon from '../components/Icon.svelte';
  import { horseColor, horseNumberColor } from '../lib/rules';
  import { game } from '../store/game.svelte';

  const room = $derived(game.room!);
  const g = $derived(room.game);
  const winner = $derived(g?.winner ?? null);
  const givers = $derived(
    room.players.filter((p) => p.sips_to_give > 0).sort((a, b) => b.sips_to_give - a.sips_to_give),
  );
  const drinkers = $derived([...room.players].sort((a, b) => b.sips_drunk - a.sips_drunk));
  const maxDrunk = $derived(Math.max(1, ...room.players.map((p) => p.sips_drunk)));
  const myShare = $derived(game.you?.sips_to_give ?? 0);
</script>

<main class="safe-x safe-top mx-auto flex min-h-dvh max-w-md flex-col pb-44">
  <header class="flex items-center justify-between py-1">
    <button type="button" class="btn-icon" onclick={() => game.leave()} aria-label="Leave room">
      <Icon name="back" />
    </button>
    <span class="chip">Results</span>
    <span class="size-10"></span>
  </header>

  <section class="pt-6 pb-8 text-center">
    {#if winner !== null}
      <!-- Winner's rosette: brass ring around the horse's saddle cloth. -->
      <div
        class="relative mx-auto size-32"
        in:scale={{ start: 0.4, duration: 600, easing: backOut }}
      >
        <div
          class="absolute inset-0 rounded-full"
          style="background: repeating-conic-gradient(var(--color-beer-300) 0 10deg, var(--color-beer-500) 10deg 20deg)"
        ></div>
        <div
          class="cloth absolute inset-3 rounded-full! text-5xl"
          style="--c:{horseColor(winner)};--n:{horseNumberColor(
            winner,
          )}; box-shadow: 0 0 0 3px var(--color-ink-950)"
        >
          {winner}
        </div>
      </div>
      <p
        class="mt-6 text-xs font-semibold tracking-[0.3em] text-beer-400 uppercase"
        in:fly={{ y: 12, delay: 150 }}
      >
        Official result
      </p>
      <h1
        class="mt-1 font-display text-4xl font-black tracking-tight"
        in:fly={{ y: 12, delay: 200 }}
      >
        Horse {winner} wins!
      </h1>
    {:else}
      <h1 class="font-display text-4xl font-extrabold tracking-tight">Game over</h1>
    {/if}
    <p class="mt-2 text-ink-300" in:fly={{ y: 12, delay: 300 }}>
      Every horse {winner} card hands out <b class="text-beer-300">1 sip</b>
    </p>
  </section>

  {#if myShare > 0}
    <div
      class="mb-4 rounded-3xl bg-mint-400 p-5 text-center text-ink-950"
      in:scale={{ start: 0.9, delay: 400 }}
    >
      <div class="font-display text-3xl font-extrabold">
        You hand out {myShare}
        {myShare === 1 ? 'sip' : 'sips'}
      </div>
      <p class="mt-1 text-sm font-medium opacity-80">Choose your victims wisely</p>
    </div>
  {/if}

  <section class="card p-4">
    <h2 class="mb-2 px-1 font-display text-lg font-bold">Hand out drinks</h2>
    {#if givers.length === 0}
      <p class="px-1 pb-1 text-sm text-ink-400">
        Nobody held horse {winner}, so there are no drinks to hand out.
      </p>
    {:else}
      <ul class="space-y-1">
        {#each givers as p (p.id)}
          <li class="flex items-center gap-3 rounded-2xl px-1 py-1.5">
            <Avatar name={p.name} seat={p.seat} />
            <span class="flex-1 truncate font-semibold">
              {p.id === game.youId ? 'You' : p.name}
            </span>
            <span class="font-display text-lg font-bold text-mint-300 tabular-nums"
              >gives {p.sips_to_give}</span
            >
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <section class="card mt-4 p-4">
    <h2 class="mb-3 px-1 font-display text-lg font-bold">Sips drunk</h2>
    <ul class="space-y-2.5">
      {#each drinkers as p, i (p.id)}
        <li class="flex items-center gap-3 px-1">
          <span class="w-4 text-center text-xs font-bold text-ink-500 tabular-nums">{i + 1}</span>
          <span class="w-24 truncate text-sm font-semibold"
            >{p.id === game.youId ? 'You' : p.name}</span
          >
          <span class="relative h-2.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
            <span
              class="absolute inset-y-0 left-0 rounded-full bg-beer-400 transition-[width] duration-700"
              style="width:{(p.sips_drunk / maxDrunk) * 100}%"
            ></span>
          </span>
          <span class="w-8 text-right font-display font-bold tabular-nums">{p.sips_drunk}</span>
        </li>
      {/each}
    </ul>
  </section>
</main>

<div class="safe-x safe-bottom fixed inset-x-0 bottom-0 border-t border-white/10 bg-ink-950 pt-4">
  <div class="mx-auto max-w-md">
    {#if game.isHost}
      <button
        type="button"
        class="btn btn-primary h-16 w-full text-lg"
        disabled={game.busy === 'rematch'}
        onclick={() => game.rematch()}
      >
        {#if game.busy === 'rematch'}<span class="spinner"></span> Shuffling…{:else}<Icon
            name="again"
            size={20}
          /> Rematch{/if}
      </button>
      <p class="mt-2 text-center text-xs text-ink-400">Same players, fresh deal</p>
    {:else}
      <div class="card flex h-16 items-center justify-center gap-3 text-ink-300">
        <span class="spinner text-beer-400"></span>
        Waiting for <b class="text-ink-100">{game.host?.name ?? 'the host'}</b> to call a rematch…
      </div>
    {/if}
  </div>
</div>
