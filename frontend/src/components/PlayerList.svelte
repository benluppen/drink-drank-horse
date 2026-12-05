<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fly } from 'svelte/transition';
  import type { Player } from '../api/protocol';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  let {
    players,
    youId,
    currentSeat = null,
    canKick = false,
    showSips = false,
    onkick,
  }: {
    players: Player[];
    youId: string | null;
    currentSeat?: number | null;
    canKick?: boolean;
    showSips?: boolean;
    onkick?: (id: string) => void;
  } = $props();

  let confirming = $state<string | null>(null);

  function kick(id: string) {
    if (confirming === id) {
      onkick?.(id);
      confirming = null;
    } else {
      confirming = id;
      setTimeout(() => {
        if (confirming === id) confirming = null;
      }, 3000);
    }
  }
</script>

<ul class="flex flex-col">
  {#each players as p (p.id)}
    {@const isYou = p.id === youId}
    {@const turn = currentSeat !== null && p.seat === currentSeat}
    <li
      class="flex items-center gap-3 rounded-2xl px-2 py-2 transition {turn ? 'bg-beer-400/10' : ''}"
      animate:flip={{ duration: 220 }}
      in:fly={{ x: -12, duration: 220 }}
    >
      <Avatar name={p.name} seat={p.seat} dim={!p.connected} />
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5">
          <span class="truncate font-semibold {p.connected ? '' : 'text-ink-400'}">{p.name}</span>
          {#if p.is_host}
            <span class="text-beer-400" title="Host"><Icon name="crown" size={14} /></span>
          {/if}
          {#if isYou}
            <span class="rounded-full bg-white/10 px-1.5 py-px text-[10px] font-bold tracking-wide text-ink-200 uppercase">you</span>
          {/if}
        </div>
        <div class="text-xs text-ink-400">
          {#if !p.connected}
            Offline
          {:else if turn}
            <span class="font-semibold text-beer-300">Rolling now</span>
          {:else if p.hand_count !== null && showSips}
            {p.hand_count} {p.hand_count === 1 ? 'card' : 'cards'}
          {:else}
            Seat {p.seat + 1}
          {/if}
        </div>
      </div>
      {#if showSips}
        <div class="text-right leading-tight">
          <div class="font-display text-lg font-bold tabular-nums">{p.sips_drunk}</div>
          <div class="text-[10px] tracking-wide text-ink-400 uppercase">sips</div>
        </div>
      {/if}
      {#if canKick && !isYou}
        <button
          type="button"
          class="rounded-xl px-2.5 py-1.5 text-xs font-semibold transition {confirming === p.id
            ? 'bg-berry-500 text-white'
            : 'text-ink-400 hover:bg-white/5 hover:text-berry-300'}"
          onclick={() => kick(p.id)}
          aria-label="Remove {p.name}"
        >
          {#if confirming === p.id}Remove?{:else}<Icon name="kick" size={16} />{/if}
        </button>
      {/if}
    </li>
  {/each}
</ul>
