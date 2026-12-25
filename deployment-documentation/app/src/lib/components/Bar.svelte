<script>
  import { resolve } from '$app/paths';
  import Lockup from './Lockup.svelte';
  import { afterNavigate, goto } from '$app/navigation';
  import { page } from '$app/state';
  import pages from '#lib/pages.json';
  import index from '#lib/search.json';

  let open = $state(false), finding = $state(false), query = $state(''), chosen = $state(0);
  const link = (slug) => slug === 'docs' ? resolve('/docs') : resolve('/docs/[slug]', { slug });
  const hits = $derived.by(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return index.slice(0, 8);
    return index.map((e) => {
      const all = `${e.t} ${e.h} ${e.x}`.toLowerCase();
      let score = 0;
      for (const w of words) {
        if (!all.includes(w)) return { e, score: -1 };
        score += 1 + (e.t.toLowerCase().includes(w) ? 8 : 0) + (e.h.toLowerCase().includes(w) ? 4 : 0);
      }
      return { e, score };
    }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 8).map((r) => r.e);
  });
  const slugOf = (e) => e.u.split('.html')[0];
  const focus = (node) => node.focus();
  function search() { finding = true; open = false; query = ''; chosen = 0; }
  function keys(event) {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
    if ((event.key === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing)) { event.preventDefault(); search(); }
    else if (event.key === 'Escape') open = finding = false;
    else if (finding && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      chosen = (chosen + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % (hits.length || 1);
    } else if (finding && event.key === 'Enter' && hits[chosen]) goto(link(slugOf(hits[chosen])));
  }
  afterNavigate(() => { open = finding = false; });
</script>

<svelte:window onkeydown={keys} />

<header class={['top', { dark: ['/map', '/city', '/proof'].includes(page.route.id) }]}>
  <a class="home" href={resolve('/')}><Lockup short /></a>
  <nav aria-label="Main">
    {#if __MAP__}<a href={resolve('/map')} aria-current={page.route.id === '/map' ? 'page' : undefined}>map</a>{/if}
    <a href={resolve('/city')} aria-current={page.route.id === '/city' ? 'page' : undefined}>city</a>
    <a href={resolve('/proof')} aria-current={page.route.id === '/proof' ? 'page' : undefined}>proof</a>
    <a href={resolve('/docs')} aria-current={page.route.id?.startsWith('/docs') ? 'page' : undefined}>docs</a>
  </nav>
  <div class="tools">
    {#if page.route.id?.startsWith('/docs')}
      <button type="button" onclick={search}>search</button>
      <button type="button" aria-expanded={open} onclick={() => (open = !open)}>index</button>
    {/if}
  </div>
</header>

{#if open}
  <aside class="side open" aria-label="All pages">
    <header><button type="button" class="shut" {@attach focus} onclick={() => (open = false)}>close</button></header>
    <ol>
      {#each pages as p, i}
        <li><a href={link(p.slug)}>{p.name}</a></li>
      {/each}
    </ol>
  </aside>
{/if}

{#if finding}
  <div class="modal open" role="presentation" onclick={(e) => e.target === e.currentTarget && (finding = false)}>
    <div class="box" role="dialog" aria-modal="true" aria-label="Search the documentation">
      <input type="text" placeholder="Search modules, endpoints, metrics" aria-label="Search" bind:value={query} oninput={() => (chosen = 0)} {@attach focus} />
      <ul>
        {#each hits as e, i}
          <li><a class={{ sel: i === chosen }} href={link(slugOf(e))}><b>{e.t}</b><span>{e.s} · {e.x.slice(0, 100)}</span></a></li>
        {:else}
          <li><a href={resolve('/docs')}><b>No match</b><span>Try a module name, an endpoint or a metric.</span></a></li>
        {/each}
      </ul>
    </div>
  </div>
{/if}

<style>
  .top { position: relative; z-index: 5; display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; gap: 12px; padding: 14px 24px 20px; }
  .top .home { grid-column: 2; grid-row: 1; font-size: 18px; font-weight: 500; }
  .top .home:hover { text-decoration: none; }
  .top.dark .home :global(svg) { display: none; } :global(body:has(main .sheet.lost:first-child, main.sheet.lost, .sheet.paper)) .top.dark { color: #000; }
  .tools { display: flex; justify-content: flex-end; gap: 22px; }
  .top.dark { position: absolute; inset: 0 0 auto; color: #FDFDFB; pointer-events: none; }
  .top a, .top button { pointer-events: auto; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: none; font: 700 18px var(--g); letter-spacing: -.02em; }
  .top a:hover, .top button:hover, .top a[aria-current] { background: none; color: inherit; text-decoration: underline; text-underline-offset: 5px; text-decoration-thickness: 2px; }
  nav { display: flex; gap: 22px; grid-column: 1; grid-row: 1; }
  @media (max-width: 560px) {
    .top { grid-template-columns: 1fr auto; padding: 12px 16px 14px; } .top a, .top button { font-size: 16px; } nav, .tools { gap: 14px; }
    .top .home { grid-column: 1 / -1; justify-self: center; } nav { grid-row: 2; } .tools { grid-row: 2; }
    /* over the city there is only room for the circles */
    .top.dark { grid-template-columns: auto 1fr; align-items: center; } .top.dark .home { grid-column: 1; } .top.dark nav { grid-column: 2; grid-row: 1; justify-content: flex-end; }
    .top.dark .tools, .top.dark .home :global(.lines) { display: none; }
  }
</style>
