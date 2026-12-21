<script lang="ts">
  import {docHref} from '#lib/links.ts';
  import {FOOTER_SENTENCE, type NavGroup} from '#lib/site.ts';
  let {groups}: {groups: NavGroup[]} = $props();
</script>

<footer class="site-footer">
  <span>{FOOTER_SENTENCE} Street map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</span>
  <details>
    <summary>All pages</summary>
    <div class="site-map">
      {#each groups as group (group.name)}
        <section>
          <h2>{group.name}</h2>
          <ul>
            {#each group.pages as p (p.slug)}
              <li><a href={docHref(p.slug)}>{p.title}</a></li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  </details>
</footer>
