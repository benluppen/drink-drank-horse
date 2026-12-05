<script lang="ts">
  import { generate } from 'lean-qr';

  let { url, size = 200, class: className = '' }: { url: string; size?: number; class?: string } = $props();

  /** One SVG path of dark modules — crisp at any size and cheap to render. */
  const qr = $derived.by(() => {
    try {
      const code = generate(url);
      const n = code.size;
      let d = '';
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          if (code.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
        }
      }
      return { n, d };
    } catch {
      return null;
    }
  });
</script>

<div
  class="inline-flex rounded-3xl bg-white p-3.5 shadow-[0_20px_50px_-20px_rgb(255_190_61/0.45)] {className}"
>
  {#if qr}
    <svg
      width={size}
      height={size}
      viewBox="-1 -1 {qr.n + 2} {qr.n + 2}"
      shape-rendering="crispEdges"
      role="img"
      aria-label="QR code for {url}"
    >
      <path d={qr.d} fill="#07080f" />
    </svg>
  {:else}
    <div class="grid place-items-center text-sm text-ink-700" style="width:{size}px;height:{size}px">
      QR unavailable
    </div>
  {/if}
</div>
