<script>
  import { resolve, asset } from '$app/paths';
  import pages from '#lib/pages.json';
  import { still } from '#lib/still.js';
  import * as art from '#lib/art.js';
  import { simulate } from '#lib/allocation.js';
  import Cover from './Cover.svelte';
  import { save } from '#lib/save.js';

  let { slug } = $props();
  const files = import.meta.glob('../content/*.html', { query: '?raw', import: 'default', eager: true });
  const i = $derived(pages.findIndex((p) => p.slug === slug));
  const doc = $derived(pages[i]);
  const link = (s) => s === 'docs' ? resolve('/docs') : resolve('/docs/[slug]', { slug: s });
  // Content files use doc:, route: and #anchor links; turn them into real addresses.
  const body = $derived(files[`../content/${slug}.html`]
    .replace(/href="doc:([a-z-]+)(#[^"]*)?"/g, (_, s, hash = '') => `href="${link(s)}${hash}"`)
    .replace(/href="route:\/"/g, `href="${resolve('/')}"`)
    .replace(/href="route:\/proof"/g, `href="${resolve('/proof')}"`)
    .replace(/href="asset:([^"]+)"/g, (_, f) => `href="${asset('/' + f)}"`)
    .replace(/(<a\b[^>]*?\s)href="#(?!\/)([^"]+)"/g, (_, tag, id) => `${tag}href="${link(slug)}#${id}"`));
  let current = $state('');

  function behaviour(root) {
    const cleanups = [];
    for (const button of root.querySelectorAll('.code > header button')) {
      button.onclick = async () => {
        const text = [...button.closest('.code').querySelectorAll('pre .line')].map((l) => [...l.childNodes].filter((n) => !n.classList?.contains('ln')).map((n) => n.textContent).join('')).join('\n');
        try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; } catch { button.textContent = 'Select'; }
        setTimeout(() => (button.textContent = 'Copy'), 1400);
      };
    }
    const spy = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) current = e.target.id;
    }, { rootMargin: '-60px 0px -72% 0px' });
    root.querySelectorAll('h2[id], h3[id]').forEach((h) => spy.observe(h));
    cleanups.push(() => spy.disconnect());

    for (const canvas of root.querySelectorAll('canvas.plate')) {
      const kind = canvas.id.slice(3);
      if (kind === 'dive') {
        const sea = art.dive(canvas, (W, H) => ({ x: W / 2, y: H / 2, s: H * .66 }));
        cleanups.push(() => sea.destroy());
      } else cleanups.push(still(kind)(canvas));
    }

    // the preview cannot follow a download link, so hand the file over properly
    for (const a of root.querySelectorAll('a[href$=".zip"]')) {
      a.onclick = async (event) => {
        event.preventDefault();
        try { await save('nito-zenin-brand.zip', await (await fetch(a.href)).blob()); } catch { a.textContent = 'Download not available here'; }
      };
    }

    const widget = root.querySelector('#alloc-widget');
    if (widget) {
      const value = (id) => +widget.querySelector('#' + id).value;
      const run = () => {
        for (const o of widget.querySelectorAll('output')) {
          const id = o.getAttribute('for');
          o.textContent = value(id) + (id === 'a-det' ? '%' : '');
        }
        const capacity = value('a-cap'), background = value('a-bg');
        const r = simulate({ west: value('a-t1'), east: value('a-t2'), capacity, background, detour: value('a-det') / 100, detailed: true });
        const mine = r.coordinated, other = r.fastest.minutes, total = background + mine.junction;
        const saving = other ? (other - mine.minutes) / other * 100 : 0;
        widget.querySelector('#a-out').innerHTML =
          `<table><thead><tr><th>Route</th><th class="num">Trips</th></tr></thead><tbody>${['A', 'B', 'D', 'E'].map((n) => `<tr><td>${n}</td><td class="num">${mine.counts[n]}</td></tr>`).join('')}</tbody></table>` +
          `<p>Junction J load: ${total} of ${capacity} trips${total > capacity ? ' (over)' : ''}</p>` +
          `<div class="bar"><i class="${total > capacity ? 'over' : ''}" style="width:${Math.min(100, total / capacity * 100)}%"></i><b style="left:${Math.min(100, background / capacity * 100)}%"></b></div>` +
          `<p><b>${mine.minutes.toFixed(1)}</b> vehicle-minutes coordinated vs <b>${other.toFixed(1)}</b> when each group takes its fastest route, <b>${Math.abs(saving).toFixed(1)}% ${saving < 0 ? 'more' : 'less'}</b>. Overflow trips: <b>${mine.overflow}</b>.</p>`;
      };
      widget.addEventListener('input', run);
      run();
      cleanups.push(() => widget.removeEventListener('input', run));
    }
    return () => cleanups.forEach((f) => f());
  }
</script>

<svelte:head><title>{doc.name} · Nito Zenin docs</title><meta name="description" content={doc.desc} /></svelte:head>

<Cover title={doc.title} />

{#if slug === 'docs'}
  <nav class="giant" aria-label="All pages">{#each pages.slice(1) as p}<a href={link(p.slug)}>{p.name}</a>{/each}</nav>
{/if}

<div class={['page', { solo: !doc.toc.length }]}>
  {#if doc.toc.length}
    <aside class="toc" aria-label="On this page">
      <h6>On this page</h6>
      {#each doc.toc as t}<a class={{ l3: t.sub, on: current === t.id }} href="{link(slug)}#{t.id}">{t.text}</a>{/each}
    </aside>
  {/if}
  {#key slug}<main class="doc" id="content" {@attach behaviour}>{@html body}</main>{/key}
</div>

<nav class="onward" aria-label="Previous and next page">
  {#if i > 0}<a href={link(pages[i - 1].slug)}>← {pages[i - 1].name}</a>{:else}<span></span>{/if}
  {#if i < pages.length - 1}<a href={link(pages[i + 1].slug)}>{pages[i + 1].name} →</a>{/if}
</nav>
