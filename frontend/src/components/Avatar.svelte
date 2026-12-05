<script lang="ts">
  let {
    name,
    seat = 0,
    size = 36,
    dim = false,
  }: { name: string; seat?: number; size?: number; dim?: boolean } = $props();

  const HUES = [38, 340, 160, 210, 270, 20, 190, 300, 90, 0, 240, 120];
  const hue = $derived(HUES[Math.abs(seat) % HUES.length]);
  const initial = $derived((name.trim()[0] ?? '?').toUpperCase());
</script>

<span
  class="inline-grid shrink-0 place-items-center rounded-full font-display font-bold transition"
  class:opacity-40={dim}
  style="width:{size}px;height:{size}px;font-size:{size * 0.44}px;background:hsl({hue} 85% 62% / 0.18);color:hsl({hue} 90% 74%);box-shadow:inset 0 0 0 1.5px hsl({hue} 85% 62% / 0.35)"
  aria-hidden="true"
>
  {initial}
</span>
