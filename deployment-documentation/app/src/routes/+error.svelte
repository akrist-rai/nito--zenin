<script>
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
</script>

<svelte:head><title>Page not found · Nito Zenin</title></svelte:head>

<div class="page solo"><main class="doc"><h2>Wrong turn</h2><p>{page.status}: {page.error?.message}. <a href={resolve('/docs')}>Go to the docs home</a>.</p></main></div>
