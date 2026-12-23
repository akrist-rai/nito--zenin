<script>
  import { resolve } from '$app/paths';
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

<header class={['top', { dark: page.route.id === '/city' }]}>
  <a href={resolve('/')}>nito zenin</a>
  <nav aria-label="Main">
    <a href={resolve('/city')} aria-current={page.route.id === '/city' ? 'page' : undefined}>city</a>
    <a href={resolve('/proof')} aria-current={page.route.id === '/proof' ? 'page' : undefined}>proof</a>
    <a href={resolve('/docs')} aria-current={page.route.id?.startsWith('/docs') ? 'page' : undefined}>docs</a>
    {#if page.route.id?.startsWith('/docs')}
      <button type="button" onclick={search}>search</button>
      <button type="button" aria-expanded={open} onclick={() => (open = !open)}>index</button>
    {/if}
  </nav>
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
  .top { position: relative; z-index: 5; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 20px 24px; }
  .top.dark { position: absolute; inset: 0 0 auto; color: #FDFDFB; pointer-events: none; }
  .top a, .top button { pointer-events: auto; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: none; font: 700 18px var(--g); letter-spacing: -.02em; }
  .top a:hover, .top button:hover, .top a[aria-current] { background: none; color: inherit; text-decoration: underline; text-underline-offset: 5px; text-decoration-thickness: 2px; }
  nav { display: flex; gap: 22px; }
  @media (max-width: 560px) { .top { padding: 16px; } .top a, .top button { font-size: 16px; } nav { gap: 14px; } }
</style>
