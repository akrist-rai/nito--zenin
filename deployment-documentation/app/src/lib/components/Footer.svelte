<script>
  import { resolve } from '$app/paths';
</script>

<footer>
  <nav aria-label="Footer">
    <a href={resolve('/')}>start</a>
    <a href={resolve('/city')}>city</a>
    <a href={resolve('/proof')}>proof</a>
    <a href={resolve('/docs')}>docs</a>
  </nav>
  <p class="name">nito zenin <span>© 2026</span></p>
</footer>

<style>
  /* the two states of the site: apart is red, as one is blue */
  footer { position: relative; container-type: inline-size; padding: 22px 24px 0; background: #E5362B; color: #141414; overflow: hidden; transition: background .35s, color .35s; }
  footer:hover, footer:focus-within { background: #0B4FD9; color: #FDFDFB; }
  nav { display: flex; flex-wrap: wrap; gap: 8px 22px; }
  a { color: inherit; text-decoration: none; font: 700 20px var(--g); letter-spacing: -.02em; }
  a:hover, a:focus-visible { background: none; color: inherit; text-decoration: underline; text-underline-offset: 5px; }
  a:focus-visible { outline-color: currentColor; }
  .name { margin: 9cqw 0 2.4cqw; font: 700 14cqw/.8 var(--g); letter-spacing: -.065em; white-space: nowrap; }
  @media (max-width: 560px) { footer { padding-inline: 16px; } }
  @media print { footer { display: none; } }
</style>
