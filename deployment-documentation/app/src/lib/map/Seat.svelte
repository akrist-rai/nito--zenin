<script>
  // What a driver sees of the vehicle from the seat: the frame of the windscreen, the wheel, and wipers when it rains.
  let { wet = false, still = false } = $props();
</script>

<div class="seat" aria-hidden="true">
  <svg class="frame" viewBox="0 0 1000 600" preserveAspectRatio="none">
    <path d="M0 0H1000V600H0Z M34 26Q500 8 966 26L1000 470Q500 440 0 470Z" fill-rule="evenodd" />
  </svg>
  {#if wet}<svg class={['wipers', { still }]} viewBox="0 0 1000 600" preserveAspectRatio="xMidYMax slice"><path d="M300 474L120 330" /><path d="M700 474L520 330" /></svg>{/if}
  <svg class="wheel" viewBox="0 0 300 300"><circle cx="150" cy="150" r="126" /><path d="M28 150H110M190 150H272M150 190V272" /><rect x="104" y="112" width="92" height="78" rx="14" /></svg>
</div>

<style>
  .seat { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; color: #141414; }
  svg { position: absolute; display: block; } .frame { inset: 0; width: 100%; height: 100%; fill: currentColor; }
  .wheel { right: 13%; bottom: -21%; width: min(42%, 420px); fill: none; stroke: #3A3C46; stroke-width: 22; } .wheel path { stroke-width: 26; } .wheel rect { fill: #3A3C46; stroke: none; }
  .wipers { inset: 0; width: 100%; height: 100%; stroke: #4A4D5A; stroke-width: 7; } .wipers path { transform-box: fill-box; transform-origin: 100% 100%; animation: wipe 1.5s ease-in-out infinite alternate; } .wipers.still path { animation: none; }
  @keyframes wipe { from { transform: rotate(-32deg); } to { transform: rotate(74deg); } }
  @media (prefers-reduced-motion: reduce) { .wipers path { animation: none; } }
</style>
