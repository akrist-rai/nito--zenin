---
title: Essays: the reasoning behind the numbers
date: Dec 21, 2026
group: Essays
order: 5
decisions: D14, D42
---

::tldr Four short essays, each answering one question: a summary, a drawn picture, the real record or code, and a closing box of what we are not claiming. Read them in order or pick the question you care about.

:::metrics
4 | essays, each with a drawn figure and a "not claiming" box | simulated | #list | = the build checks the pattern
0.986 to 0.004 | why one model cannot pick the route | simulated | /docs/why-not-one-model/ | - advice changes what it predicts
9.09% to 0.18% | why the first number was too good | simulated | /docs/why-the-first-number-was-too-good/ | = same runs, fairer baseline
16 to 20 of 72 | how much Indian data we have | measured | /docs/how-we-collect-city-data/ | - no night pairs
:::

## The four questions {#list}

:::steps
Why not let one model pick the route? | A model that names the fastest road sends everyone down it. What splits riders instead, with the real function and one real replay window. [Read](/docs/why-not-one-model/) | simulated
Why was the first number too good? | 9.09% against a herd, 0.18% against riders who choose a little at random, and what happens when that assumption moves. [Read](/docs/why-the-first-number-was-too-good/) | simulated
How do we catch the sudden dodge? | A running tally against a threshold, why the first threshold failed, and what the simulation can and cannot say. [Read](/docs/catching-the-sudden-dodge/) | simulated
How do we collect city data? | A feed with no history, a laptop that sleeps, a cloud collector not yet running on schedule, and the real counts. [Read](/docs/how-we-collect-city-data/) | measured
:::

:::compare How an essay is built
### Every essay has
- a one-paragraph tl;dr and its status
- a drawn figure with real alt text
- the real record or code it rests on
- a last box: "What we are not claiming"
- links to the decisions behind it
+++
### If you want only numbers
- [Scoreboard](/docs/scoreboard/): every metric, one page
- [What we found](/docs/findings/): the verdict
- [Evidence](/docs/evidence/): the ledger
:::
