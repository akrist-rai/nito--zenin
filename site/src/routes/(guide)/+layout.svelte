<script lang="ts">
  import '../../app.css';
  import '../../styles/visuals.css';
  import '../../styles/dark.css';
  import Nav from '#lib/components/Nav.svelte';
  import Footer from '#lib/components/Footer.svelte';
  let {data, children} = $props();
</script>

<!-- Full page loads between pages: the guide is static HTML, and only the decision log has client code. -->
<div class="page" data-sveltekit-reload>
  <a class="skip" href="#main">Skip to content</a>
  <Nav />
  <main id="main">{@render children()}</main>
  <Footer groups={data.groups} />
</div>
