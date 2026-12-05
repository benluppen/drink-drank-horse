<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import Avatar from '../components/Avatar.svelte';
  import Dice from '../components/Dice.svelte';
  import Hand from '../components/Hand.svelte';
  import HowToPlay from '../components/HowToPlay.svelte';
  import Icon from '../components/Icon.svelte';
  import JoinOverlay from '../components/JoinOverlay.svelte';
  import JoinQR from '../components/JoinQR.svelte';
  import PlayerList from '../components/PlayerList.svelte';
  import ShareButton from '../components/ShareButton.svelte';
  import Sheet from '../components/Sheet.svelte';
  import Track from '../components/Track.svelte';
  import TurnTimer from '../components/TurnTimer.svelte';
  import { inviteUrl } from '../config';
  import { countCards } from '../lib/rules';
  import { game } from '../store/game.svelte';

  const room = $derived(game.room!);
  const g = $derived(room.game);
  const hand = $derived(game.you?.hand ?? []);
  const myCounts = $derived(new Map(countCards(hand).map((c) => [c.horse, c.count])));
  const scratching = $derived(room.phase === 'scratch');
  const current = $derived(game.currentPlayer);
  const rolling = $derived(game.busy === 'roll');

  const pot = Tween.of(() => g?.pot ?? 0, { duration: 500, easing: cubicOut });

  // The server sends a roll's events before the snapshot with the new board, so while the
  // dice are still tumbling the track keeps showing the board from before the roll.
  let settledSeq = $state<number | null>(null);
  let rollArea = $state<HTMLElement | null>(null);
  const diceRolling = $derived(game.lastRoll !== null && game.lastRoll.seq !== settledSeq);
  type Board = { positions: Record<number, number>; scratches: number[]; winner: number | null };
  let board = $state<Board | null>(null);
  $effect(() => {
    const next: Board | null = g
      ? { positions: g.positions, scratches: g.scratches, winner: g.winner }
      : null;
    if (next && diceRolling && untrack(() => board)) return;
    board = next;
  });

  // "Ana rolled 7 · 7 moves" → headline + detail
  const captionHead = $derived(game.caption.split(' · ')[0] ?? '');
  const captionRest = $derived(game.caption.split(' · ').slice(1).join(' · '));

  let showTable = $state(false);
  let showJoin = $state(false);
  let showRules = $state(false);
  let confirmLeave = $state(false);

  function leave() {
    if (!confirmLeave) {
      confirmLeave = true;
      setTimeout(() => (confirmLeave = false), 3000);
      return;
    }
    game.leave();
  }
</script>

<main class="safe-x safe-top safe-bottom mx-auto flex h-dvh max-w-lg flex-col overflow-hidden">
  <!-- Top bar -->
  <header class="flex items-center gap-2 py-1">
    <button
      type="button"
      class="-ml-1.5 flex min-h-11 items-center gap-2.5 rounded-xl py-1 pr-3 pl-1.5 active:bg-white/5"
      onclick={() => (showJoin = true)}
      aria-label="Show QR code so friends can join with code {room.code}"
    >
      <span class="grid size-8 place-items-center rounded-md bg-rail text-ink-950">
        <Icon name="qr" size={22} />
      </span>
      <span class="flex flex-col items-start leading-tight">
        <span class="text-[10px] font-bold tracking-[0.08em] text-ink-400 uppercase"
          >Scan to join</span
        >
        <span class="font-display text-xl font-black tracking-[0.18em] text-beer-300"
          >{room.code}</span
        >
      </span>
    </button>
    <div class="ml-auto flex items-center">
      <button
        type="button"
        class="btn-icon"
        onclick={() => (showRules = true)}
        aria-label="How to play"
      >
        <Icon name="help" />
      </button>
      <button
        type="button"
        class="btn-icon w-auto gap-1.5 px-2.5"
        onclick={() => (showTable = true)}
        aria-label="Players and invite"
      >
        <Icon name="users" />
        <span class="text-sm font-semibold tabular-nums">{room.players.length}</span>
      </button>
    </div>
  </header>

  <!-- Track -->
  <section class="min-h-0 flex-1 pt-3 pb-2">
    {#if board}
      <Track
        positions={board.positions}
        scratches={board.scratches}
        winner={board.winner}
        {myCounts}
        lastMoved={diceRolling ? null : game.lastMoved}
      />
    {/if}
  </section>

  <!-- Pot + last roll -->
  <section class="card flex items-center gap-3 px-4 py-3">
    <!-- Tote board: amber digits on black, like the odds board by the rail. -->
    <div class="tote flex w-16 shrink-0 flex-col items-center rounded-lg py-1.5">
      <span class="text-[9px] font-bold tracking-[0.2em] text-beer-400/80 uppercase">Pot</span>
      <span class="tote-digits text-3xl leading-none font-bold tabular-nums">
        {Math.round(pot.current)}
      </span>
    </div>
    <Dice
      dice={game.lastRoll?.dice ?? g?.last_roll ?? null}
      seq={game.lastRoll?.seq ?? 0}
      size={40}
      origin={rollArea}
      onsettled={(s) => (settledSeq = s)}
    />
    <div class="min-w-0 flex-1 leading-tight">
      {#if game.caption}
        <div class="truncate font-semibold">{captionHead}</div>
        <div class="truncate text-sm text-ink-400">{captionRest || ' '}</div>
      {:else}
        <div class="font-semibold">{scratching ? 'Scratch phase' : 'And they’re off!'}</div>
        <div class="text-sm text-ink-400">
          {scratching ? 'First 4 totals rolled get scratched' : 'Each roll moves that horse'}
        </div>
      {/if}
    </div>
  </section>

  <!-- Hand -->
  <section class="mt-3">
    <div class="mb-1 flex items-baseline justify-between">
      <span class="text-[10px] font-bold tracking-[0.16em] text-ink-400 uppercase">Your horses</span
      >
      <span class="text-xs text-ink-400">
        {hand.length}
        {hand.length === 1 ? 'card' : 'cards'} · {game.you?.sips_drunk ?? 0} sips drunk
      </span>
    </div>
    <Hand {hand} winner={g?.winner ?? null} />
  </section>

  <!-- Turn + Roll -->
  <section class="mt-3 flex items-center gap-3" bind:this={rollArea}>
    <TurnTimer deadline={game.turnDeadline} highlight={game.isMyTurn} size={56} />
    {#if game.isMyTurn}
      <button
        type="button"
        class="btn btn-primary h-16 flex-1 text-xl"
        disabled={rolling}
        onclick={() => game.roll()}
      >
        {#if rolling}<span class="spinner"></span> Rolling…{:else}Roll the dice{/if}
      </button>
    {:else}
      <div
        class="flex h-16 min-w-0 flex-1 items-center gap-3 rounded-xl bg-white/[0.05] px-4"
        aria-live="polite"
      >
        {#if current}
          <Avatar name={current.name} seat={current.seat} size={32} />
          <span class="truncate text-ink-300"
            ><b class="text-ink-100">{current.name}</b> is rolling…</span
          >
        {:else}
          <span class="text-ink-400">Waiting…</span>
        {/if}
      </div>
    {/if}
  </section>
</main>

<JoinOverlay bind:open={showJoin} url={inviteUrl(room.code)} code={room.code} />

<Sheet bind:open={showTable} title="Table">
  <PlayerList
    players={room.players}
    youId={game.youId}
    currentSeat={g?.turn_seat ?? null}
    canKick={game.isHost}
    showSips
    onkick={(id) => game.kick(id)}
  />

  <div class="mt-5 flex items-center gap-4 rounded-3xl bg-white/[0.04] p-4">
    <JoinQR url={inviteUrl(room.code)} size={96} class="p-2! rounded-2xl!" />
    <div class="min-w-0 flex-1">
      <div class="font-semibold">Friends running late?</div>
      <p class="mt-0.5 text-sm text-ink-400">
        They can join mid-race with code <b class="text-ink-100">{room.code}</b>.
      </p>
      <ShareButton
        url={inviteUrl(room.code)}
        code={room.code}
        class="btn btn-secondary mt-3 min-h-10 w-full text-sm"
      />
    </div>
  </div>

  <button type="button" class="btn btn-danger mt-4 w-full" onclick={leave}>
    <Icon name="leave" size={18} />
    {confirmLeave ? 'Tap again to leave' : 'Leave game'}
  </button>
</Sheet>

<Sheet bind:open={showRules} title="How to play">
  <HowToPlay />
</Sheet>

<style>
  .tote {
    background: #0a0a08;
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.08);
  }
  .tote-digits {
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
    color: #ffb13b;
  }
</style>
