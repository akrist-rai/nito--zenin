<script>
  import '#lib/posters.css';
  import { asset, resolve } from '$app/paths';
  import ProofPoster from '#lib/components/ProofPoster.svelte';
  import { LOOK } from '#lib/flows.js';
  import { save } from '#lib/save.js';
  import anaheim from '#lib/bench/anaheim.json';
  import siouxfalls from '#lib/bench/siouxfalls.json';

  let failed = $state(false);
  async function download() {
    try {
      const text = await (await fetch(asset('/rebalance.py'))).text();
      await save(window.claude ? 'rebalance.py.txt' : 'rebalance.py', new Blob([text], { type: 'text/plain' }));
    } catch { failed = true; }
  }
</script>

<svelte:head><title>Proof · Nito Zenin</title><meta name="description" content="The Nito Zenin allocator run live on two published test networks, Anaheim and Sioux Falls, drawn on their real streets and compared with drivers who know their best routes." /></svelte:head>

<main>
  <ProofPoster first data={anaheim} map="anaheim" state="california" at="33°50′N 117°54′W">
    104,694 trips on the 914 links of the published anaheim test network, solved in this page. one pass places every trip once and never corrects the early ones. going back does.
  </ProofPoster>
  <ProofPoster data={siouxfalls} map="siouxfalls" state="south dakota" at="43°33′N 96°44′W" look={{ ...LOOK, at: [0.47, 0.5], zoom: 1.2 }}>
    360,600 trips on 76 links: the classic debugging network, far fuller than anaheim. here the first pass loses badly, and going back matters most.
  </ProofPoster>

  <section class="fine">
    <h2>READ THIS BEFORE QUOTING IT</h2>
    <ol>
      <li><span>Demand is known in advance, and every driver follows the route given.</span></li>
      <li><span>Only trips that have not left can be revisited, so requests must be held as a batch.</span></li>
      <li><span>The revisits are not in the service yet. It does one pass, the one that loses here.</span></li>
      <li><span>The revisits rank routes by added delay. Keeping the documented ranking gains less: −1.29% and −2.87%.</span></li>
      <li><span>The delay curves are the datasets’ own. Anaheim is from 1992. The streets under it are today’s.</span></li>
    </ol>
    <div class="rule">
      <p>for every trip, ten times:</p>
      <ol>
        <li>lift it off its route</li>
        <li>price each route by the delay the trip adds to everyone<code>Σ (x + 1) t(x + 1) − x t(x)</code></li>
        <li>put it on the cheapest one that is at most 20% slower than the quickest</li>
      </ol>
      <p>where a road takes<code>t(x) = t₀ (1 + 0.15 (x / c)⁴)</code></p>
      <button type="button" onclick={download}>take the python</button> <a href={resolve('/docs/[slug]', { slug: 'coordination' })}>read how it works</a>
      <span aria-live="polite">{failed ? 'not saved here: it is in static/rebalance.py' : ''}</span>
    </div>
    <p class="data">Data: <a href="https://github.com/bstabler/TransportationNetworks" target="_blank" rel="noreferrer">Transportation Networks for Research</a>, for academic research only. Anaheim provided by Jeff Ban and Ray Jayakrishnan.</p>
  </section>
</main>

<style>
  .fine { padding: 5vh 24px 6vh; background: #FDFDFB; color: #141414; font-family: var(--t); display: grid; grid-template-columns: 1.25fr 1fr; gap: 0 5vw; }
  h2 { grid-column: 1 / -1; margin: 0 0 .5em; font: 400 min(6vw, 100px)/1 var(--t); letter-spacing: -.03em; }
  ol { margin: 0; padding: 0; list-style: none; counter-reset: n; }
  .fine > ol li { margin: 0 0 14px; font-size: clamp(16px, 1.5vw, 24px); line-height: 1.5; }
  .fine > ol span { background: #DDEB3A; box-decoration-break: clone; -webkit-box-decoration-break: clone; padding: .12em .4em 0; }
  .fine > ol span::before { counter-increment: n; content: counter(n) '. '; }
  .rule { font-size: clamp(15px, 1.25vw, 20px); line-height: 1.5; border-left: 3px solid #0B4FD9; padding-left: 24px; color: #0B4FD9; }
  .rule p { margin: 0 0 8px; } .rule li { counter-increment: n; margin: 0 0 8px; } .rule li::before { content: counter(n) '. '; }
  code { display: block; margin: 4px 0; color: #141414; font: 700 1.1em/1.4 var(--t); background: none; padding: 0; border: 0; }
  .rule button, .rule a { margin: 10px 18px 0 0; padding: 0; background: none; border: 0; color: #141414; cursor: pointer; font: 700 20px var(--g); letter-spacing: -.02em; text-decoration: underline; text-underline-offset: 5px; }
  .rule :is(button, a):hover { background: #DDEB3A; }
  .data { grid-column: 1 / -1; margin: 34px 0 0; font-size: 13px; }
  @media (max-width: 900px) { .fine { grid-template-columns: 1fr; padding-inline: 16px; } h2 { font-size: 10vw; } .rule { margin-top: 24px; padding-left: 16px; } }
</style>
