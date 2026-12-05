<script lang="ts">
  let { code, size = 'lg' }: { code: string; size?: 'sm' | 'lg' } = $props();
</script>

<div class="flex justify-center gap-2" aria-label="Room code {code.split('').join(' ')}">
  {#each code.split('') as ch, i (i)}
    <span
      class="grid place-items-center rounded-2xl bg-white/[0.06] font-display font-extrabold text-ink-100 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]
        {size === 'lg' ? 'h-16 w-14 text-4xl' : 'h-9 w-8 text-xl rounded-xl'}"
      style="animation: pop-in 400ms var(--ease-spring) {i * 70}ms both"
    >
      {ch}
    </span>
  {/each}
</div>
