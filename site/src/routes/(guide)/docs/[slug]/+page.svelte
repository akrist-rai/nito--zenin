<script lang="ts">
  import Doc from '#lib/components/Doc.svelte';
  import {SITE_TITLE} from '#lib/site.ts';
  let {data} = $props();
</script>

<svelte:head>
  <title>{data.page.title} · {SITE_TITLE}</title>
  <meta name="description" content={data.page.description} />
</svelte:head>
<Doc title={data.page.title} group={data.page.group} date={data.page.date} dateLabel={data.page.dateLabel} meta={data.page.meta} tldr={data.page.tldr} html={data.page.html} prev={data.prev} next={data.next} />
