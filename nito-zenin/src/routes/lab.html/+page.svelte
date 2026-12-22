<script lang="ts">
  import {labHref} from '#lib/links.ts';
  const target = labHref();
</script>

<svelte:head>
  <title>Route lab moved · Nito Zenin</title>
  <meta http-equiv="refresh" content="0; url={target}" />
  <meta name="robots" content="noindex" />
  <link rel="canonical" href={target} />
</svelte:head>
<p>The Route lab has moved to <a href={target}>{target}</a>.</p>
