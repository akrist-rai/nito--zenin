<script lang="ts">
  import Doc from '#lib/components/Doc.svelte';
  import {docHref} from '#lib/links.ts';
  import {SITE_TITLE} from '#lib/site.ts';
  let {data} = $props();
  // An old address: a static page that points to, and refreshes to, the page that now holds its content.
  // docHref() adds BASE_PATH, so the refresh works on GitHub Pages as well as locally.
  const target = $derived(data.moved ? docHref(data.moved.target) : '');
</script>

<svelte:head>
  {#if data.moved}
    <title>Moved: {data.moved.title} · {SITE_TITLE}</title>
    <meta http-equiv="refresh" content="0; url={target}" />
    <meta name="robots" content="noindex" />
    <link rel="canonical" href={target} />
  {:else if data.page}
    <title>{data.page.title} · {SITE_TITLE}</title>
    <meta name="description" content={data.page.description} />
  {/if}
</svelte:head>
{#if data.moved}
  <article class="post moved">
    <h1 class="post-title">This page has moved</h1>
    <p>Its content is now part of <a href={target}>{data.moved.title}</a>.</p>
  </article>
{:else if data.page}
  <Doc title={data.page.title} group={data.page.group} date={data.page.date} dateLabel={data.page.dateLabel} meta={data.page.meta} tldr={data.page.tldr} html={data.page.html} prev={data.prev} next={data.next} />
{/if}
