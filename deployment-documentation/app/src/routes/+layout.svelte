<script>
  import '../app.css';
  import '../minimal.css';
  import { page } from '$app/state';
  import sprite from '#lib/sprite.html?raw';
  import Bar from '#lib/components/Bar.svelte';
  import Footer from '#lib/components/Footer.svelte';
  import favicon from '#lib/favicon.svg';
  let { children } = $props();
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
{@html sprite}
{#if page.route.id !== '/'}<Bar />{/if}
{@render children()}
{#if !page.route.id?.startsWith('/docs')}<Footer />{/if}
