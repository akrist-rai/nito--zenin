<script>
  import DocPage from '#lib/components/DocPage.svelte';
  let { data } = $props();
</script>

<DocPage slug={data.slug} />
