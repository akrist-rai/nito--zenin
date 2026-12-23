<script>
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import Swarm from '#lib/components/Swarm.svelte';
  import { hold } from '#lib/hold.js';

  let held = $state(false);
  let peek = $state(false);
  let touched = false;
  const one = $derived(held || peek);

  // show the other side once, for anyone who has not tried holding yet
  onMount(() => {
    const a = setTimeout(() => (peek = !touched), 3500);
    const b = setTimeout(() => (peek = false), 6500);
    return () => { clearTimeout(a); clearTimeout(b); };
  });
  const set = (v) => { touched = true; peek = false; held = v; };
  // space works without having to focus anything first
  const space = (v) => (e) => {
    if (e.key !== ' ' || e.target !== document.body) return;
    e.preventDefault();
    set(v);
  };
</script>

<svelte:window onkeydown={space(true)} onkeyup={space(false)} onblur={() => (held = false)} />

<svelte:head><title>Nito Zenin: route as one</title><meta name="description" content="Nito Zenin shares a batch of trips across routes, so no junction takes the whole load. Hold to see the jam become one." /></svelte:head>

<main class={['stage', { one }]}>
  <Swarm {one} />
  <button type="button" class="pad" {@attach hold(set)} aria-pressed={held}>
    <span>{one ? 'route as one' : 'hold'}</span>
  </button>
  <a class="brand" href={resolve('/')}>nito zenin</a>
  <nav aria-label="Main">
    <a href={resolve('/city')}>city</a>
    <a href={resolve('/proof')}>proof</a>
    <a href={resolve('/docs')}>docs</a>
  </nav>
</main>

<style>
  .stage { position: fixed; inset: 0; background: #E5362B; color: #141414; overflow: hidden; transition: background .35s, color .35s; }
  .stage.one { background: #0B4FD9; color: #FDFDFB; }
  .pad { position: absolute; inset: 0; width: 100%; background: none; border: 0; color: inherit; cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .pad span { position: absolute; left: 0; right: 0; bottom: 7vh; font: 700 clamp(28px, 5vw, 64px)/1 var(--g); letter-spacing: -.04em; }
  .pad:focus-visible { outline: 4px solid currentColor; outline-offset: -10px; }
  a { color: inherit; text-decoration: none; font: 700 18px var(--g); letter-spacing: -.02em; }
  a:hover, a:focus-visible { background: none; color: inherit; text-decoration: underline; text-underline-offset: 5px; }
  .brand { position: absolute; top: 22px; left: 24px; }
  nav { position: absolute; top: 22px; right: 24px; display: flex; gap: 22px; }
</style>
