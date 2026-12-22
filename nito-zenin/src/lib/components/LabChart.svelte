<script lang="ts">
  import type {ReplayResult} from '#lib/replay.ts';

  let {result, step = $bindable(13)}: {result: ReplayResult; step: number} = $props();
  const percent = (v: number) => Math.round(v * 100) + '%';
  const w = $derived(result.windows[step]);
  const clock = $derived(Math.floor(w.elapsed_s / 60) + (w.elapsed_s % 60 ? ':30' : ':00'));
  const eventInfo = $derived(result.event === 'none' ? 'No change injected.'
    : `Choices shift from minute 6 to 12. ${result.detection_s ? 'The monitor raised a warning during the shift.' : 'The monitor raised no warning during the shift.'}`);
</script>

<section class="timeline">
  <h2>Who still chooses B? <output id="clock" for="step">{clock}</output></h2>
  <p>Share of 40 independent riders in each window. Slide to inspect an assignment.</p>
  <!-- The bars are a mouse shortcut for the slider below, which carries the same choice for keyboards and screen readers. -->
  <div id="bars" aria-hidden="true">
    {#each result.windows as win, i (i)}
      <div class:active={i === step} role="presentation" onclick={() => (step = i)}><i style:height={percent(win.share)}></i></div>
    {/each}
  </div>
  <input type="range" id="step" aria-label="Departure window, in half-minute steps from the start of the replay" min="0" max="35" bind:value={step}>
  <div class="ticks"><span>0 min</span><span>6 min</span><span>12 min</span><span>18 min</span></div>
  <div id="signal">{w.alert ? 'Avoidance warning' : 'Monitoring'} · {percent(w.share)} chose B against a {percent(w.reference ?? 0)} reference. {eventInfo}</div>
</section>
