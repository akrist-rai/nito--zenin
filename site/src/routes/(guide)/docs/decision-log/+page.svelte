<script lang="ts">
  import Doc from '#lib/components/Doc.svelte';
  import DecisionLog from '#lib/components/DecisionLog.svelte';
  import {SITE_TITLE} from '#lib/site.ts';
  let {data} = $props();
</script>

<svelte:head>
  <title>{data.page.title} · {SITE_TITLE}</title>
  <meta name="description" content={data.page.description} />
</svelte:head>
<Doc title={data.page.title} group={data.page.group} date={data.page.date} dateLabel={data.page.dateLabel} meta={data.page.meta} tldr={data.page.tldr} html="" prev={data.prev} next={data.next}>
  <DecisionLog rows={data.rows} process={data.process} processSummary={data.processSummary} chips={data.chips} before={data.before} after={data.after} />
</Doc>
