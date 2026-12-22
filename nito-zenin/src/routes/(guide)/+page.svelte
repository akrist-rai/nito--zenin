<script lang="ts">
  import Doc from '#lib/components/Doc.svelte';
  import {HOME_TITLE} from '#lib/site.ts';
  let {data} = $props();
</script>

<svelte:head>
  <title>{HOME_TITLE}</title>
  <meta name="description" content={data.page.description} />
</svelte:head>
<Doc title={data.page.title} date={data.page.date} dateLabel={data.page.dateLabel} meta={data.page.meta} tldr={data.page.tldr} html={data.page.html} next={data.next} />
