<script lang="ts">
  import { fly } from 'svelte/transition';
  import HowToPlay from '../components/HowToPlay.svelte';
  import Icon from '../components/Icon.svelte';
  import RoomCode from '../components/RoomCode.svelte';
  import Sheet from '../components/Sheet.svelte';
  import { NAME_MAX, normalizeCode } from '../lib/rules';
  import { game } from '../store/game.svelte';
  import { loadName } from '../store/session';

  let name = $state(loadName());
  let code = $state('');
  let showRules = $state(false);

  const invite = $derived(game.inviteCode);
  const working = $derived(game.busy === 'create' || game.busy === 'join');

  function onCodeInput(e: Event & { currentTarget: HTMLInputElement }) {
    code = normalizeCode(e.currentTarget.value);
    e.currentTarget.value = code;
    game.clearFormError();
  }

  function host() {
    game.createRoom(name);
  }

  function join(e: SubmitEvent) {
    e.preventDefault();
    game.joinRoom(invite ?? code, name);
  }
</script>

<main class="safe-x safe-top safe-bottom mx-auto flex min-h-dvh max-w-md flex-col">
  <header class="pt-6 pb-8 text-center min-[400px]:pt-10">
    <div
      class="mx-auto grid size-24 place-items-center rounded-[2rem] text-5xl shadow-[0_20px_60px_-15px_rgb(245_163_0/0.6)]"
      style="background: linear-gradient(150deg, var(--color-beer-300), var(--color-beer-500)); animation: float 5s ease-in-out infinite"
      aria-hidden="true"
    >
      🐎
    </div>
    <h1 class="mt-7 font-display text-[3.25rem] leading-[0.92] font-extrabold tracking-tight">
      Drink Drank<br /><span class="text-beer-400">Horse</span>
    </h1>
    <p class="mx-auto mt-4 max-w-xs text-balance text-ink-300">
      The horse race dice game — with drinks. Everyone plays from their own phone.
    </p>
  </header>

  {#if invite}
    <form class="card p-5" onsubmit={join} in:fly={{ y: 16, duration: 250 }}>
      <div class="mb-5 text-center">
        <div class="label">You're invited to room</div>
        <RoomCode code={invite} size="sm" />
      </div>
      <label class="label" for="name">Your name</label>
      <input
        id="name"
        class="input"
        bind:value={name}
        oninput={() => game.clearFormError()}
        placeholder="e.g. Seabiscuit"
        maxlength={NAME_MAX}
        autocomplete="nickname"
        enterkeyhint="go"
      />
      {#if game.formError}
        <p class="mt-3 text-sm font-medium text-berry-300" role="alert">{game.formError}</p>
      {/if}
      <button class="btn btn-primary mt-4 w-full text-lg" disabled={working || !name.trim()}>
        {#if game.busy === 'join'}<span class="spinner"></span> Joining…{:else}Join the race{/if}
      </button>
    </form>
    <button type="button" class="btn btn-ghost mx-auto mt-3 text-sm" onclick={() => game.dismissInvite()}>
      Host my own game instead
    </button>
  {:else}
    <div class="card p-5" in:fly={{ y: 16, duration: 250 }}>
      <label class="label" for="name">Your name</label>
      <input
        id="name"
        class="input"
        bind:value={name}
        oninput={() => game.clearFormError()}
        placeholder="e.g. Seabiscuit"
        maxlength={NAME_MAX}
        autocomplete="nickname"
        enterkeyhint="done"
      />

      <button
        type="button"
        class="btn btn-primary mt-4 w-full text-lg"
        onclick={host}
        disabled={working || !name.trim()}
      >
        {#if game.busy === 'create'}<span class="spinner"></span> Creating room…{:else}Host a new game{/if}
      </button>

      <div class="my-5 flex items-center gap-3 text-xs font-semibold tracking-[0.14em] text-ink-500 uppercase">
        <span class="h-px flex-1 bg-white/10"></span>or join a friend<span class="h-px flex-1 bg-white/10"></span>
      </div>

      <form class="flex gap-2" onsubmit={join}>
        <input
          class="input min-w-0 flex-1 text-center font-display text-xl font-bold tracking-[0.45em] uppercase placeholder:tracking-[0.3em]"
          value={code}
          oninput={onCodeInput}
          placeholder="CODE"
          maxlength={4}
          autocapitalize="characters"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="go"
          aria-label="Room code"
        />
        <button class="btn btn-secondary" disabled={working || code.length !== 4 || !name.trim()}>
          {#if game.busy === 'join'}<span class="spinner"></span>{:else}Join{/if}
        </button>
      </form>

      {#if game.formError}
        <p class="mt-3 text-sm font-medium text-berry-300" role="alert">{game.formError}</p>
      {/if}
    </div>
  {/if}

  <button type="button" class="btn btn-ghost mx-auto mt-4 text-sm" onclick={() => (showRules = true)}>
    <Icon name="help" size={18} /> How to play
  </button>

  {#if game.transportKind === 'mock'}
    <p class="mx-auto mt-2 max-w-xs rounded-2xl bg-white/[0.04] px-4 py-3 text-center text-xs text-ink-400">
      <b class="text-ink-200">Demo mode</b> — no server needed; bots play along. Join code
      <b class="text-ink-200">LATE</b> to drop into a race already underway.
    </p>
  {/if}

  <footer class="mt-auto pt-10 text-center text-xs text-ink-500">
    Drink responsibly. Water counts as a sip. 💧
  </footer>
</main>

<Sheet bind:open={showRules} title="How to play">
  <HowToPlay />
</Sheet>
