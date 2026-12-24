<script>
  let { data } = $props();
  const App = $derived(data.App);
</script>

<svelte:head><title>Map · Nito Zenin</title><meta name="description" content="Pick a start and an end and get a way chosen with the project's own speed forecast." /></svelte:head>
<App />
