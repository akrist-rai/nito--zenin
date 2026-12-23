<script>
  // One end of the trip: type a place, or use where you are, or tap the map.
  import { question } from './ask.js';

  let { label, city, who, near = null, value = null, onpick, onfocus } = $props();
  let text = $state(''), list = $state.raw([]), open = $state(false), chosen = $state(-1), note = $state('');
  let last = 0, box;
  const id = $props.id();
  $effect(() => { text = value?.name.toLowerCase() ?? ''; });

  async function look() {
    const mine = ++last, q = text.trim() === value?.name.toLowerCase() ? '' : text.trim();
    const found = await question(`search?${new URLSearchParams({ city, q, who, ...(near && { near: near.join() }) })}`);
    if (mine !== last) return;
    list = Array.isArray(found) ? found : []; chosen = list.length && q ? 0 : -1; note = found.error ? 'routing is off' : q && !list.length ? 'no place with that name' : '';
  }
  function take([name, kind, lon, lat]) { last++; open = false; note = ''; onpick({ name, kind, lon, lat }); text = name.toLowerCase(); box.blur(); }
  function here() {
    if (!navigator.geolocation) return (note = 'this device does not say where it is');
    note = 'looking for you';
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const found = await question(`search?${new URLSearchParams({ city, at: `${coords.longitude},${coords.latitude}` })}`);
      if (found[0]) take(found[0]); else note = found.error ? 'routing is off' : 'you are outside this city';
    }, () => (note = 'this device does not say where it is'), { enableHighAccuracy: true, timeout: 9000 });
  }
  function keys(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.length) chosen = (chosen + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length; }
    else if (e.key === 'Enter' && list[Math.max(0, chosen)]) take(list[Math.max(0, chosen)]);
    else if (e.key === 'Escape') { open = false; box.blur(); }
  }
</script>

<label for={id}>{label}</label>
<div class="field">
  <input {id} bind:this={box} bind:value={text} type="text" autocomplete="off" spellcheck="false" placeholder="a place or a street" role="combobox" aria-expanded={open} aria-controls="{id}-list" aria-autocomplete="list"
    aria-activedescendant={open && chosen >= 0 ? `${id}-${chosen}` : undefined} oninput={look} onkeydown={keys} onfocus={() => { open = true; box.select(); onfocus?.(); look(); }} onblur={() => { open = false; text = value?.name.toLowerCase() ?? ''; }} />
  {#if open}
    <div class="drop">
      <ul id="{id}-list" role="listbox" aria-label="Places">
        {#each list as p, i (i)}
          <li id="{id}-{i}" role="option" aria-selected={i === chosen} onpointerdown={(e) => { e.preventDefault(); take(p); }}><b>{p[0].toLowerCase()}</b> <span>{p[1]}{p[4] ? `, ${p[4].toLowerCase()}` : ''}</span></li>
        {/each}
      </ul>
      <p>{#if note}<span aria-live="polite">{note}</span>{:else}or tap the map{/if} <button type="button" tabindex="-1" onpointerdown={(e) => { e.preventDefault(); here(); }}>where i am</button></p>
    </div>
  {/if}
</div>

<style>
  label { opacity: .62; cursor: text; }
  .field { position: relative; min-width: 0; }
  input { width: 100%; padding: 0 0 1px; background: none; border: 0; border-bottom: 3px solid; border-radius: 0; color: inherit; font: inherit; letter-spacing: inherit; text-overflow: ellipsis; }
  input::placeholder { color: inherit; opacity: .4; }
  input:focus { outline: none; border-bottom-color: #DDEB3A; }
  .drop { position: absolute; z-index: 9; left: 0; right: 0; top: 100%; background: #F0EDE3; color: #141414; border: 4px solid #141414; font: 400 15px/1.3 var(--t); letter-spacing: 0; }
  ul { list-style: none; margin: 0; padding: 0; max-height: 46svh; overflow: auto; }
  li { padding: 7px 10px 6px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li b { font: 700 17px/1.2 var(--g); letter-spacing: -.02em; }
  li[aria-selected=true], li:hover { background: #DDEB3A; }
  p { display: flex; justify-content: space-between; gap: 12px; margin: 0; padding: 7px 10px 6px; border-top: 1px solid; font-size: 14px; }
  button { padding: 0; background: none; border: 0; font: 700 14px/1.3 var(--t); text-decoration: underline; text-underline-offset: 3px; }
</style>
