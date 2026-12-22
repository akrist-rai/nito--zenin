<script lang="ts">
  import {page} from '$app/state';
  import {docHref, homeHref} from '#lib/links.ts';
  import {PRIMARY_NAV, SITE_TITLE} from '#lib/site.ts';
</script>

<header class="site-header">
  <a class="home" href={homeHref()}>{SITE_TITLE}</a>
  <nav aria-label="Primary">
    {#each PRIMARY_NAV as item (item.slug)}
      {@const href = docHref(item.slug)}
      <a {href} aria-current={page.url.pathname === href ? 'page' : undefined}>{item.label}</a>{' '}
    {/each}
  </nav>
</header>
