<script lang="ts">
  import type {ReplayEvent} from '#lib/replay.ts';

  let {event = $bindable('delay'), demand = $bindable(36), seed = $bindable(7), disabled = false, onrun, onchange}: {
    event: ReplayEvent; demand: number; seed: number; disabled?: boolean; onrun: () => void; onchange?: () => void;
  } = $props();
</script>

<!-- A real <form>: Enter runs the replay and every control is reachable and operable from the keyboard. -->
<form onsubmit={(e) => { e.preventDefault(); onrun(); }} oninput={() => onchange?.()}>
  <label>Route B scenario
    <select id="event" bind:value={event} {disabled}>
      <option value="delay">Riders avoid a 90 s delay</option>
      <option value="shift">Riders avoid a clear road</option>
      <option value="none">Usual traffic</option>
    </select>
  </label>
  <label>Opted-in trips per 30 s
    <input type="number" id="demand" min="0" max="120" step="1" bind:value={demand} required {disabled}>
  </label>
  <label>Random seed
    <input type="number" id="seed" min="0" max="9999" step="1" bind:value={seed} required {disabled}>
  </label>
  <button type="submit" {disabled}>Run replay</button>
</form>
