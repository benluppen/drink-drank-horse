<script lang="ts">
  /**
   * A horse seen from above, head up, with its number on the saddle cloth.
   *
   * It stands still. While `galloping`, the legs run a gallop whose timing comes from the
   * parent through two CSS variables, so the hooves can stay planted on the turf:
   *  --stride  how long one stride takes
   *  --reach   how far (in this SVG's 30×70 units) each hoof travels either side of rest
   */
  import { horseCoat, horseColor, horseNumberColor } from '../lib/rules';

  let { horse, galloping = false }: { horse: number; galloping?: boolean } = $props();

  const coat = $derived(horseCoat(horse));
  const cloth = $derived(horseColor(horse));
  const number = $derived(horseNumberColor(horse));
</script>

<svg class="horse" class:galloping viewBox="0 0 30 70" aria-hidden="true">
  <!-- Legs sit under the body; only their reach shows while galloping. -->
  <ellipse class="leg lf" cx="5.8" cy="24" rx="1.7" ry="4.6" fill={coat.mane} />
  <ellipse class="leg rf" cx="24.2" cy="24" rx="1.7" ry="4.6" fill={coat.mane} />
  <ellipse class="leg lh" cx="4.8" cy="52" rx="1.9" ry="4.8" fill={coat.mane} />
  <ellipse class="leg rh" cx="25.2" cy="52" rx="1.9" ry="4.8" fill={coat.mane} />
  <g class="body">
    <path class="tail" d="M15 57 C12 62 18 65 14 69.5" stroke={coat.mane} />
    <ellipse cx="15" cy="49" rx="11" ry="10" fill={coat.coat} />
    <ellipse cx="15" cy="38" rx="10.5" ry="12" fill={coat.coat} />
    <ellipse cx="15" cy="27" rx="9.5" ry="7.5" fill={coat.coat} />
    <path d="M11 27 L12 14 L18 14 L19 27 Z" fill={coat.coat} />
    <ellipse cx="15" cy="9" rx="4.6" ry="8" fill={coat.coat} />
    <path d="M12 4.5 L11 0.6 L13.9 3 Z M18 4.5 L19 0.6 L16.1 3 Z" fill={coat.coat} />
    <path class="mane" d="M15 26 L15 12" stroke={coat.mane} />
    <rect class="saddle" x="3.2" y="28.5" width="23.6" height="20" rx="3.5" fill={cloth} />
    <text class="number" x="15" y="44" fill={number}>{horse}</text>
  </g>
</svg>

<style>
  .horse {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .mane {
    fill: none;
    stroke-width: 2.2;
    stroke-linecap: round;
  }
  .tail {
    fill: none;
    stroke-width: 3;
    stroke-linecap: round;
  }
  .saddle {
    stroke: rgb(0 0 0 / 0.35);
    stroke-width: 0.8;
  }
  .number {
    font: 900 15.5px var(--font-display);
    text-anchor: middle;
  }

  .leg,
  .body,
  .tail {
    transform-box: fill-box;
    transform-origin: center;
  }
  .tail {
    transform-origin: top;
  }

  /* While a hoof is down (0–55% of a stride) it slides back at the speed the horse moves up
     the board, so it stays planted on the turf; then it lifts and swings forward. Hooves land
     one after another: back left, back right, front left, front right. */
  .galloping .leg {
    animation: stride var(--stride, 300ms) linear infinite;
  }
  .galloping .rh {
    animation-delay: calc(var(--stride, 300ms) * -0.12);
  }
  .galloping .lf {
    animation-delay: calc(var(--stride, 300ms) * -0.34);
  }
  .galloping .rf {
    animation-delay: calc(var(--stride, 300ms) * -0.46);
  }
  .galloping .body {
    animation: surge var(--stride, 300ms) ease-in-out infinite;
  }
  .galloping .tail {
    animation: flick var(--stride, 300ms) ease-in-out infinite alternate;
  }

  @keyframes stride {
    0% {
      transform: translateY(calc(var(--reach, 0px) * -1));
    }
    55% {
      transform: translateY(var(--reach, 0px));
      animation-timing-function: ease-in-out;
    }
    78% {
      transform: translateY(0) scale(1.35, 1.1);
    }
    100% {
      transform: translateY(calc(var(--reach, 0px) * -1));
    }
  }
  @keyframes surge {
    0%,
    100% {
      transform: scale(1);
    }
    65% {
      transform: scale(1.04);
    }
  }
  @keyframes flick {
    from {
      transform: rotate(-9deg);
    }
    to {
      transform: rotate(9deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .galloping .leg,
    .galloping .body,
    .galloping .tail {
      animation: none;
    }
  }
</style>
