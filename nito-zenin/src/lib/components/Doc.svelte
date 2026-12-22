<script lang="ts">
  import {docHref} from '#lib/links.ts';
  import type {PageRef} from '#lib/site.ts';

  type Props = {
    title: string; date: string; tldr: string; html: string; group?: string; dateLabel?: string; meta?: string;
    prev?: PageRef | null; next?: PageRef | null;
  };
  let {title, date, tldr, html, group, dateLabel = 'Last reviewed', meta, prev = null, next = null, children}: Props & {children?: import('svelte').Snippet} = $props();
</script>

<!-- The text is first-party markdown rendered at build time by src/lib/markdown.ts (no user input reaches it). -->
<article class="post">
  {#if group}<p class="post-group">{group}</p>{/if}
  <h1 class="post-title">{title}</h1>
  {#if meta}<p class="post-date">{@html meta}</p>{:else}<p class="post-date">{dateLabel} {date}</p>{/if}
  <p class="tldr"><strong>tl;dr:</strong> <span>{@html tldr}</span></p>
  {#if children}{@render children()}{:else}<div>{@html html}</div>{/if}
  {#if prev || next}
    <nav class="post-nav" aria-label="Previous and next page">
      {#if prev}<a href={docHref(prev.slug)}><span class="vh">Previous article </span>← {prev.title}</a>{:else}<span></span>{/if}
      {#if next}<a href={docHref(next.slug)}><span class="vh">Next article </span>{next.title} →</a>{:else}<span></span>{/if}
    </nav>
  {/if}
</article>
