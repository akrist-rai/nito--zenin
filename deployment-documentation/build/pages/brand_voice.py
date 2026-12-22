from lib.ui import callout, card, chip, grid, snip, table

PAGE = dict(slug="brand-voice", title="Voice and use", lede=(
    "How Nito Zenin sounds, which words mean exactly one thing, how numbers are written, and what the identity looks like on the "
    "surfaces a developer actually touches: a README, a terminal, a browser tab, a link preview."),
    tags=[chip("built", "voice rules"), chip("built", "terminology"), chip("built", "applications")])

B = "assets/brand/"


def body():
    return f"""
<h2>Voice</h2>
{grid(2,
 card("Plain and exact", "<p>Short sentences, concrete nouns, and the number instead of the adjective. “Saves 9.09% of vehicle-minutes against a herd” beats “significantly reduces congestion”.</p>", "1", "check"),
 card("Evidence beside the claim", "<p>A claim carries its dataset, its run count and a status chip in the same place. A reader should never have to open a second page to learn whether a number was measured or simulated.</p>", "2", "flask"),
 card("The limit is part of the sentence", "<p>Say what the result does <em>not</em> show, once, where it applies. Do not apologize on every page and do not hide it in a footer.</p>", "3", "warn"),
 card("Diagram first", "<p>If a relationship has more than three parts, draw it. Prose then explains only what the picture cannot: the reason, the cost, the failure.</p>", "4", "chart"))}
<p>The tone is that of a colleague who has read the code: confident where there is a test, careful where there is not, never promotional.</p>

<h2>Terminology</h2>
{table(["Use", "Means", "Do not say", "Why"],
 [["<strong>allocator</strong>", "the function that turns a batch, routes and link costs into counts per route", "optimizer, AI router", "it is a greedy marginal-cost rule, not a global optimum"],
  ["<strong>batch</strong>", "trips departing in the same window that compete for the same links", "queue, crowd", "the unit of work is the window"],
  ["<strong>herd</strong> · <strong>herding</strong>", "every rider in a group picking the same fastest route", "stampede, panic", "a precise, simulated baseline"],
  ["<strong>coordinated</strong>", "routes assigned by one allocator pricing marginal delay", "smart, intelligent", "describes the mechanism"],
  ["<strong>cohort</strong> · <strong>unadvised</strong>", "riders who choose without advice, used as the control", "sample, test group", "the cohort is what makes the detector trustworthy"],
  ["<strong>vehicle-minutes</strong>", "total minutes spent on the road by all vehicles in a scenario", "delay saved, time saved", "the metric the benchmarks report"],
  ["<strong>marginal cost</strong>", "extra total delay one more trip imposes on everyone", "price, toll", "no money changes hands"],
  ["<strong>detour cap</strong>", "the 20% limit on how much longer than its best route a rider may be sent", "tolerance", "a hard filter, not a preference"],
  ["<strong>caution</strong>", "+20 s added to a distrusted route after a detector alarm", "penalty, ban", "a nudge on cost; the route stays eligible"],
  ["<strong>live</strong>", "a feed that is polled now", "real-time", "forecasts and allocation run per window, not per millisecond"],
  ["<strong>validation MAE</strong>", "mean absolute error on the held-out split, with units", "accuracy %", "error and accuracy are different quantities"]])}

<h2>Writing rules</h2>
{table(["Do", "Don't"],
 [["Write “ST-Mamba, 2.816 mph MAE on METR-LA validation”", "Write “state-of-the-art accuracy”"], ["Write “40 paired seeds, better in 40 of 40”", "Write “consistently outperforms”"],
  ["Write “a simulated saving against a herd-by-construction baseline”", "Write “reduces congestion by 9%”"], ["Say what to run: <code>python -m experiments.detector_compare</code>", "Say “see the experiments folder”"],
  ["Explain the impact of a snippet on the app", "Paste code with no consequence stated"], ["Name the file and line range", "Say “somewhere in the service”"],
  ["Describe what a product optimizes, from its public documentation", "Rank a competitor without a benchmark"]])}

<h2>Numbers</h2>
{table(["Thing", "Format", "Example"],
 [["Thousands", "comma", "24,793 parameters"], ["Units", "thin gap before the unit; SI for time and size", "16.3 ms · 586,971 B · 103 MB"], ["Ranges", "en dash, no spaces", "16–23 ms · seeds 100–139"],
  ["Percent", "two decimals when the value is below 10, one above", "9.09% · 34.5%"], ["Intervals", "square brackets, same precision", "5.22 [5.12, 5.33]"], ["Speeds", "mph for METR-LA, km/h for India; never mix in one table", "2.816 mph · 38 km/h"],
  ["Time", "five-minute steps as “+15 min”; windows as “30 s”", "+60 min · 36 half-minute windows"], ["Paths", "repository-relative, in code style", "<code>controllers/coordination.py</code>"]])}

<h2>Applications</h2>
<h3>Browser tab and bookmarks</h3>
<p><img src="favicon.svg" alt="" style="height:44px;vertical-align:middle"> &nbsp; <code>favicon.svg</code> is the blue tile. Page titles read <code>Page · Nito Zenin deployment documentation</code>.</p>
<h3>Link preview</h3>
<p><img src="assets/img/og.png" alt="Open graph card: Nito Zenin, Route as one." style="max-width:100%;border:1px solid #cfcfe8"></p>
<p>1200 × 630, junction-blue ground with the halftone street network, the stacked lockup in white and the tagline. Referenced by <code>og:image</code> and <code>twitter:image</code> on every page.</p>
<h3>README header</h3>
{snip('''<p align="center">
  <img src="docs/brand/lockup-horizontal-blue.svg" alt="Nito Zenin" height="64">
</p>
<p align="center"><b>Route as one.</b> Coordinated routing and traffic forecasting.</p>''', "html", "README.md")}
<h3>Terminal banner</h3>
{snip('''  ┌─╮ ╭─┐
  │ ╲ ╱ │   NITO ZENIN
  ╰─╯ ╰─╯   Route as one.
            model ready · sha256 3f9a…c1''', "text", "startup banner (illustrative; the hash is a placeholder)")}
<p>The terminal glyph is a courtesy, not a second logo: keep it to three lines and print the model id and checksum prefix under it, because that is the information an operator actually wants at startup.</p>
<h3>Presentations and covers</h3>
<p>Cover: Midnight ground, white stacked lockup centered, one halftone panel. Content slides: Paper ground, Oswald titles in uppercase, one hand-drawn figure per slide, evidence chip bottom-left. Never more than three type sizes on a slide.</p>

<h2>Accessibility</h2>
<ul>
<li>Every diagram has a <code>&lt;title&gt;</code> and <code>&lt;desc&gt;</code> that state its content in words.</li>
<li>Text meets the ratios on the color page; status is never encoded in color alone: chips carry words.</li>
<li>Focus rings are visible, the search opens with <span class="kbd">/</span> or <span class="kbd">Ctrl</span> <span class="kbd">K</span>, and the site works without JavaScript except search, copy buttons, the halftone and the live allocator.</li>
<li>Motion is minimal and disabled under <code>prefers-reduced-motion</code>.</li>
</ul>

<h2>Asset index</h2>
{table(["Need", "Go to"],
 [["Logo files, clear space, misuse", "<a href='brand.html'>Identity</a>"], ["Hex values, contrast, fonts, type scale", "<a href='brand-color-type.html'>Color and type</a>"],
  ["Halftone, diagram kit, icons, components", "<a href='brand-graphics.html'>Graphics</a>"], ["Tokens for code", "<a href='assets/brand/tokens.css'>tokens.css</a> · <a href='assets/brand/tokens.json'>tokens.json</a>"],
  ["Icons", "<a href='assets/brand/icons.svg'>sprite</a> · <a href='assets/brand/icons/'>single files</a>"]])}
{callout("Ownership", "<p>The identity files are generated by <code>build/make_brand.py</code> from the numbers on these pages. Change a constant there, re-run it, and every logo, tile, icon and token file updates together. Do not edit the SVGs by hand.</p>", "note")}
"""
