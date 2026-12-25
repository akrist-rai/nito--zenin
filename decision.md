# Decision log

Every non-trivial decision made while reviewing and improving Nito Zenin, newest at the bottom. Each entry says **what** was decided, **why**, **what else was considered**, and **what it costs if wrong**. Times are IST (UTC+5:30).

**How to read the timestamps.** Entries D01–D13 were written on 2026-12-21 from the working ledger and git history, not as they happened. Where a git commit fixes the time, it is given. Where it does not, only the date is given. Nothing was backdated. From D14 onward each entry is written when the decision is made.

**Where this goes.** This file is the source for the "Decision log" page on the documentation site. Add new entries at the bottom; do not rewrite old ones. If a later decision reverses an earlier one, add a new entry that names it.

---

## D01 · 2026-12-20 · Research before changing code
**Decision.** Run eight read-only research agents (literature, project audit, inference cost, new applications, AI system design, data pipeline, cleanup audit, redesign) before touching any code.
**Why.** The project had many claims and little independent checking. Changing code first would have optimised the wrong things.
**Considered.** Starting a refactor straight away; asking for one combined review.
**Cost if wrong.** A day of reading. It paid back: the audits found that the 9.1% headline depends on its baseline and that the data collector was losing most of its time to laptop sleep.
**Evidence.** `research/2026-12-20/01`–`09`.

## D02 · 2026-12-20 · Keep the data collector running and do not touch its archive
**Decision.** Agents may read the city archive but never stop the collector or write under `output/`.
**Why.** The public feed has no history. Each lost hour of collection cannot be recovered, and it is the project's only Indian data.
**Considered.** Pausing it while auditing.
**Cost if wrong.** None observed. (The collector later died on a reboot; see D13.)

## D03 · 2026-12-20 · Treat "9.1% fewer vehicle-minutes" as unverified until a fair baseline exists
**Decision.** Do not quote the 9.1% figure externally. Re-measure it against a baseline where riders choose by expected travel time instead of all taking the single fastest route.
**Why.** The "fastest" baseline sends a whole group of riders down one route by construction (`controllers/replay.py:103-114`), so it is a herd. Audits predicted the real saving would be far smaller.
**Considered.** Keeping the number with a caveat.
**Cost if wrong.** A weaker headline. The result is in D09.

## D04 · 2026-12-20 · Back up three git-ignored files locally; do not commit them
**Decision.** Copy `scripts/india_project.py`, `instructions.md` and `summary.md` to a backup folder outside the repository. Do not add them to git.
**Why.** They have no backup, but the `.gitignore` change in commit `d55aeff` deliberately added them to the ignore list, and the remote repository is public. Committing would publish them.
**Considered.** `git add -f`.
**Cost if wrong.** If the owner wants them tracked, it is one command.

## D05 · 2026-12-20 · Execute the plan on its own branch in a separate worktree
**Decision.** Implement the plan on branch `phase-0-2-honest-benchmark` in a separate worktree, with a fresh implementer and a fresh reviewer for every task. Nothing is pushed or merged.
**Why.** The collector runs from the main checkout; editing it in place could change the running code. Separate reviewers catch what an implementer misses.
**Considered.** Editing `main` directly; one agent doing everything.
**Cost if wrong.** More agents and more time. Reviews found real defects in tasks 5 and 6 (D09, D11), which is the argument for this.

## D06 · 2026-12-20 · Fix a bug in the plan itself before running it
**Decision.** Before task 2, change a test in the plan that would have failed for the wrong reason (a simulated suspend of 600 s did not pass the deadline, so the helper would sleep again); use 2000 s.
**Why.** A pre-flight read of the plan found the test contradicted the code it specified.
**Cost if wrong.** None; the test is stricter in intent, not looser.

## D07 · 2026-12-20 · Choosing an execution method is not approval to restart the collector
**Decision.** Keep "restart the live collector" and "create a cloud collector" as separate, owner-approved steps.
**Why.** Restarting interrupts collection and the cloud collector publishes data and uses an external account. Those are outward-facing. (Superseded in part by D15.)

## D08 · 2026-12-20 21:42 · Report real-data coverage as found, even when it contradicts the plan
**Decision.** The coverage module reported tier 1 for all five cities; the plan expected tier 0. Record the result as a finding, not as a defect.
**Why.** The archive had grown since the earlier measurement. A reviewer checked the code for timezone and day-boundary mistakes and found none. Tier 1 here means coverage only: no model is unlocked yet.
**Evidence.** Commit `25d96af`.

## D09 · 2026-12-20 21:47 · Report the honest-baseline result, and correct the README claim it contradicted
**Decision.** Add a "softmax rider" baseline, report the saving against both baselines, and rewrite the README sentence "capacity-aware splitting alone delivered most of the gain", which the new numbers contradict.
**Why.** Measured over 40 seeds in the delay scenario: coordination saves 9.09% against all-take-the-fastest (40 of 40 seeds) but only 0.18% against softmax riders (35 of 40 seeds). Splitting alone is worse than softmax riders. Most of the gain is from not herding, not from the allocator.
**Caveat.** The softmax temperature (30 s) is assumed, not calibrated, and no sensitivity sweep has been run.
**Cost if wrong.** If real riders are closer to the herd than to softmax riders, the saving is larger. Only real assignment data can settle it.
**Evidence.** Commits `9228d19`, `147bee0`.

## D10 · 2026-12-20 · Accept a longer detector warm-up (20 windows, not 6)
**Decision.** The new route-avoidance detector learns its reference share from 20 windows, not the planned 6.
**Why.** With 6 windows the reference is noisy; meeting the false-alarm limit then needs a threshold near 10, which raises delay and misses.
**Cost if wrong.** The detector takes longer to arm after a restart. Accepted provisionally pending review.

## D11 · 2026-12-21 · Choose the detector threshold by false-alarm rate, not by speed
**Decision.** Set the detector threshold to 8, not 7, and accept one extra window of delay.
**Why.** A reviewer measured ten fresh seed blocks. At threshold 7 the new detector false-alarmed about 1.5 times as often as the old one (18.2 vs 12.4 onsets per block) and did not meet the target of one false alarm per 2,000 windows. The earlier "matched false alarms" claim came from one seed block the threshold was tuned on. At threshold 8 it false-alarms less than the old monitor and still misses nothing.
**Considered.** Keeping 7 and softening the wording; giving the detector a known reference share.
**Cost if wrong.** One extra window of detection delay (about 30 s at 30 s windows).

## D12 · 2026-12-21 · After an interruption, trust the ledger and git, and re-verify partial work
**Decision.** After the session was cut off, rebuild state from the progress ledger, `git log` and the files on disk, and tell resumed agents to re-check their own half-finished work before continuing.
**Why.** Memory of what was done does not survive an interruption; a re-dispatched task is the most expensive failure.

## D13 · 2026-12-21 08:45 · Do not restart the collector automatically after a reboot
**Decision.** On finding the collector dead after a reboot at 08:39, report it and ask, instead of restarting it.
**Why.** The main checkout still had the old code (no wall-clock cadence, no retry), so a restart would repeat the failure mode that cost the project most of its time. Superseded by D15.
**Facts.** Last snapshot around 00:12–00:17 IST. 35–36 snapshots and 15–19 usable pairs per city. Night hours (00:00–06:00 IST) are still uncovered.

---

## D14 · 2026-12-21 08:50 · Keep this decision log, and write it for the documentation site
**Decision.** Keep every decision in `decision.md` with a timestamp, the reason, the alternatives and the cost if wrong. Entries before this one are reconstructed and say so.
**Why.** The owner wants the reasoning visible on the documentation website. Reasons are the part of a project that disappears first.
**Considered.** Reconstructing exact times for old entries. Rejected: guessing times would make the log look more precise than it is.

## D15 · 2026-12-21 08:50 · Start a dedicated data agent now, with limits
**Decision.** Start an agent whose only job is the data problem. It may restart the local collector from a clean copy of the reviewed fix, keep the machine awake while it runs, and prepare (not execute) the cloud collector, a bulk-data request and a boot-time service unit. It may not create GitHub repositories, push, send email, upload data, or enable services on its own.
**Why.** The owner asked for the data problem to be handled "asap" and every uncollected hour is lost. Restarting the owner's own collector is within what they set up; publishing or contacting third parties is not.
**Considered.** Waiting for a separate approval for the restart (rejected: this request is that approval for the local restart); merging the fix branch into `main` first (rejected: a merge is the owner's call).
**Cost if wrong.** The collector runs from a temporary worktree path until the owner merges; if that path is removed, collection stops again.

## D16 · 2026-12-21 08:50 · Start a website agent in its own branch
**Decision.** Start an agent to improve both sites in `nito-zenin/` (the documentation guide and the planner and Route lab): better content, new features, and a Decision log page fed from this file. It works in its own worktree and branch.
**Why.** The owner is not satisfied with the current content. A separate branch keeps site experiments away from the data collector's working tree.
**Rule for the content.** It must use the measured numbers (D09, D11), not the earlier headline figures, and must say what is simulated and what is real.

## D17 · 2026-12-21 09:10 · Build the cloud collector first; leave the already-started local collector running
**Decision.** The owner asked for the cloud collector, not the local restart. The data agent is redirected to create one private GitHub repository for it, push only the code the collector needs, seed it with the existing history, schedule it with GitHub Actions and verify one manual run. It may not make anything public, add secrets or collaborators, or push to the public project repository. A local collector had already been started a few minutes earlier (from a clean copy of the reviewed fix, under a sleep inhibitor); it is left running and not extended.
**Why.** The laptop sleeping or rebooting is what lost most of the collection time, so a machine that does not sleep fixes the cause; a local restart only treats the symptom. Killing the local process would lose snapshots, including the night window (00:00–06:00 IST), for no gain, and it uses the already-reviewed fixes.
**Considered.** Stopping the local collector as the owner's wording ("not the local one") could be read to mean; merging the fix branch into `main` first; creating the repository publicly (rejected: the data provider's redistribution terms have not been confirmed).
**Cost if wrong.** If the owner wanted the local collector off, it runs for a few more hours writing to the same archive; stopping it is one command and loses nothing. If the private repository is not wanted, deleting it removes everything the agent created.

## D18 · 2026-12-21 08:53 · Make the site answer "what has been shown" first, and the tool manual second
**Decision.** Rebuild the site's story around the review's conclusion (what is measured, simulated, unproven and not built) and move the trip-planner manual behind it. The home page now leads with the conclusion, and a new "What we found" page and an evidence table sit before the how-to pages.
**Why.** The audit (`research/2026-12-20/16-site-audit.md`) found that a visitor could read every page and never learn that the only coordination result is synthetic, that it depends on the baseline, or that no ride-hailing app is connected. The old site was a manual for a local tool; the owner's question is whether the idea works.
**Considered.** Keeping the guide as it was and adding one "limitations" page (rejected: people read the first page and the numbers next to the claims, not a page at the end).
**Cost if wrong.** The how-to pages are one click further from the home page. URLs of the existing pages are unchanged, so no link breaks.

## D19 · 2026-12-21 09:03 · Show both baselines side by side in the Route lab, and keep the lab's headline from standing alone
**Decision.** The lab now shows five policies, two result boxes (against everyone-takes-the-fastest and against softmax riders), a saving column for each baseline on every table row, a "Simulated" notice above the controls, and a plain 40-run summary under the table. The Route lab page repeats the same two numbers. The old "X% less travel time" box that compared only with the herd is gone.
**Why.** The lab already received the softmax policy from the server and discarded it, so a reader saw 9.5% and nothing else. Against softmax riders the same run saves 0.1%. Showing one number without the other is the misleading part, not either number alone.
**Considered.** A dropdown to choose the baseline (rejected: the default view would still hide one); hiding the herd baseline (rejected: it is what makes the allocator look good, and readers should see why).
**Cost if wrong.** The lab is busier. The numbers in the 40-run summary are typed text, so they go stale if the replay code or the default changes; a test on the Python side pins the replay logic, and the page says how to reproduce them.

## D20 · 2026-12-21 09:03 · Publish no detector speed, miss or false-alarm figures; describe the method only
**Decision.** Remove "warning after one minute", "two low shares in a row" and the 3.35 vehicle-minute clear-road cost from the Route lab page, the lab text and the findings. Say in words what the monitor does, say it is being replaced by a sequential (CUSUM) detector, and say no speed figure is claimed yet. A test fails the build if those phrases come back. The lab still shows, per window, whether its current monitor raised a warning.
**Why.** The detector comparison is not final, and the old figure came from a drop (40% to 2%) so large that a one-minute catch is close to guaranteed. Quoting it would repeat an overclaim the review found.
**Considered.** Keeping the old figures with a caveat (rejected: a number with a caveat is still the number people remember).
**Cost if wrong.** The page is less concrete about the thing the project wants to claim most. The evidence table marks the row "unproven" and names the pending note, so it is easy to fill in later.
**Needs update later.** `findings.md` (section 3), `evidence.md` (learning from behaviour), `route-lab.md` (clear-road section), `architecture.md` (share detector row) once `11-detector-comparison.md` is final.

## D21 · 2026-12-21 09:03 · Relax the old rule that the guide ships only traveller pages
**Decision.** Change the test that listed exactly nine pages and banned the words "architecture", "benchmark" and "ST-Mamba" from the guide. It now lists the new pages and the two generated-input folders, and still bans "Kaggle", "API reference" and links into `learning/`.
**Why.** The rule was an earlier decision to keep research talk out of a trip-planning guide. The owner has said the content is not good enough, and the review says the guide's job is to state what is and is not shown. That cannot be done without those words. Keeping the rule would have meant deleting the evidence.
**Considered.** Moving the evidence to a second site (rejected: more to deploy, and the planner guide is where people land).
**Cost if wrong.** The guide is larger and less focused on the planner. The planner pages keep their own group and navigation, and their URLs did not change.

## D22 · 2026-12-21 09:03 · Generate the decision log and data status pages from their sources, with a committed fallback
**Decision.** The Decision log page is rendered from the repository-root `decision.md`: `npm run build` and `npm test` first run a small sync step that copies it into `content/generated/decision.md`. The Data status page is rendered from a committed JSON snapshot written by `python -m india.status_snapshot`; the site build never reads `output/`. The docs workflow now also runs when `decision.md` changes.
**Why.** Hand-copied text goes stale, and other agents keep appending to the log. The data page must show a stated date; reading a live archive at build time would hide which date it was.
**Considered.** Reading `../decision.md` directly in the page code (rejected: a checkout without the file would fail to build). Committing no copy (same reason). Committing the copy and the sync both is the compromise: the build is self-healing and a bare checkout still works.
**Cost if wrong.** The committed copy can lag behind the file between builds, and the data page lags until someone runs the script. Both pages show their own date so the lag is visible.

## D23 · 2026-12-21 09:03 · Mark every claim with a status word, not only a colour; stack wide tables on phones
**Decision.** Add five status labels (measured, simulated, assumed, unproven, not built) as small outlined words next to claims. Meaning is in the text, with border style as a secondary cue. On narrow screens, tables turn into labelled blocks instead of scrolling sideways.
**Why.** The audit found that "synthetic" and "simulated" appeared on the site but never next to the figures they qualify. Colour alone fails for colour-blind readers and in print. The evidence table was unreadable at 390 px width in a screenshot check.
**Considered.** A legend page only (rejected: people do not scroll back to a legend).
**Cost if wrong.** More visual noise in prose. Unknown label names fail the build, so typos cannot ship as plain text.

## D24 · 2026-12-21 09:03 · Include a heavy-load result, with its limits, and leave the legacy copies alone
**Decision.** Report that the saving against softmax riders rises from about 0.2% at the default 36 trips to 7.0% and 8.6% at 90 and 120 trips (delay scenario, seeds 100 to 139), and call it a stress test of a badly overloaded junction. Do not edit the older `web/` and `docs/nito-zenin/` copies, which still say "four policies".
**Why.** Leaving the number out would make the site look like it only reports bad news for the allocator; it is the one place where coordination still helps against realistic riders, and the repo's own command reproduces it. The older copies are scheduled for removal in the cleanup plan, and editing them would enlarge the review.
**Considered.** Quoting only the default-demand results (rejected: that is selecting the number that suits the conclusion).
**Cost if wrong.** A reader may over-read the heavy-load row. The pages say the junction is overloaded in every policy and that this is not a prediction for a city.
## D25 · 2026-12-21 09:04 · Accept the Python CI with two extra dev packages and a notebook lint exclusion
**Decision.** Keep the Python CI workflow as committed: `requirements-dev.txt` carries `onnx` and `xgboost-cpu` beyond the plan, and the lint step skips `*.ipynb`.
**Why.** Without `onnx`, three export tests fail; without `xgboost`, two router tests skip silently, so CI would report green while testing less. Ruff finds 7 pre-existing issues in 3 notebooks, and fixing notebooks is outside a CI task.
**Considered.** Cleaning the notebooks in the same task (rejected: widens the diff); linting notebooks and tolerating a red CI (rejected: a red CI teaches people to ignore it).
**Cost if wrong.** Notebooks stay unlinted until cleaned, and the xgboost pin is duplicated with `requirements-router.txt`. Both are logged as follow-ups.
## D26 · 2026-12-21 09:04 · Flagship design: combine models softly, split traffic with the allocator, choose by measured metrics
**Decision.** Keep ST-Mamba as the primary forecaster, take the slow-speed alert from the risk head, and adopt a model combiner only if it beats the previous rung of the ablation ladder. Drop the idea of XGBoost choosing between models or routes per request. Route splitting stays with the marginal-cost allocator plus damping, a probability floor and per-rider random sampling.
**Why.** Measured on real METR-LA (13 validation days): a perfect per-window selector would gain only 1.5–3% over ST-Mamba, the learned gate equals a time-of-day rule and does not beat "always ST-Mamba", and a learned soft blend is no better than a fixed 80/20 blend. The classical-model findings replicate on PEMS-BAY. A per-request classifier gives identical answers for identical inputs, so it sends everyone the same way.
**Considered.** Building the hard router as the headline feature (rejected: bounded gain, only a compute saving); a deep meta-network (rejected: 13 days of data).
**Cost if wrong.** If a combiner does beat the ladder on more days and seeds, we add it later; the design keeps a slot for it. The numbers come from one 13-day block and one seed per model.

## D27 · 2026-12-21 08:50 · Restart the local collector from a clean copy of the reviewed fix
**Decision.** Start the five-city collector again from a separate, detached copy of the code at commit `25d96af` (a git worktree next to the project), writing into the existing archive `output/india`. It runs inside `systemd-inhibit --what=sleep:idle` so the laptop does not suspend while it runs, in its own session so it survives the agent that started it, with 168 cycles of 4,200 s (the script's maximum, about 8 days).
**Why.** Every hour without a collector is an hour of traffic that cannot be recovered. The main checkout still has the old code (wall-clock cadence and fetch retry missing), so restarting from it would repeat the failure that cost most of the earlier data. The first cycle collected all five cities with fresh source times and no errors.
**Considered.** Waiting for approval (the owner asked for the data problem to be handled "asap"); merging the fix branch into `main` first (a merge is the owner's call, so not done).
**Cost if wrong.** If the temporary copy is deleted the collector's code disappears and collection stops again. Only the owner should remove it. Closing the lid still suspends the laptop (`systemd` ignores sleep blockers for the lid by default).

## D28 · 2026-12-21 08:55 · Collect in the cloud as well, because the laptop cannot cover the night
**Decision.** Following the owner's instruction ("do the cloud collection to reduce the collection time, not the local one"), build a cloud collector on GitHub Actions and leave the already-started local collector running as a second copy rather than stopping it.
**Why.** The laptop is off or asleep for hours a day and the 00:00–06:00 IST day-part has never been collected. A hosted runner is on all night. Two collectors do no harm: the archive ignores a snapshot whose source time is not newer than the latest one.
**Considered.** Replacing the local collector (rejected: the owner's message came after it was started and stopping it would lose a working second source); a different host (rejected: needs an account and a card; GitHub Actions was already authenticated).
**Cost if wrong.** A scheduled run can be late or dropped (GitHub documents this); GitHub's terms say Actions are for software projects, so a data collector is a grey area (see D31).

## D29 · 2026-12-21 08:57 · Create one private repository for the cloud collector and push only the collector
**Decision.** Created a private collector repository with `--private` (checked afterwards: visibility `PRIVATE`). Branch `main` holds only the code the collector needs (the `india` package files `__init__`, `maps`, `observe`, `models`, `gate` from commit `25d96af`, `cloud_collect.py`, five OpenStreetMap layer files, collection requirements, 15 tests, the workflow, a README: 18 files, about 420 KB). Branch `data` holds the 181 existing snapshots (without our own forecast fields) so the pair chain continues, then every new snapshot. No secrets, no collaborators, nothing pushed to the existing public repository.
**Why.** The owner asked for cloud collection; the data should stay private because the feed's pages grant no redistribution permission (D32). Pushing the whole project would publish research notes and unrelated files.
**Checked before pushing.** File list and sizes, and a search of the files for tokens, keys, passwords and e-mail addresses: none found in the code, layers or snapshots.
**Considered.** A public repository (rejected: unlimited free minutes but it would publish third-party data); the whole project (rejected: unrelated and private notes).
**Cost if wrong.** The repository can be deleted with `gh repo delete`; the data branch goes with it, so pull the data first.

## D30 · 2026-12-21 09:01 · Run every 36 minutes, not every 10 or every 70
**Decision.** Scheduled run every 36 minutes (40 a day, 24 hours a day), each run collects all five cities.
**Why.** A training pair needs two snapshots 66–80 minutes apart. A simulation of 60 days with late and dropped runs gives about 18 / 16 / 14 pairs a day at 3 / 6 / 12 minutes of average delay for 36-minute spacing, against 12 / 12 / 9 for a single 70-minute chain and under 6 for hourly runs. Each run took 35–50 s, which GitHub rounds up to one billed minute, so 40 runs a day is about 1,216 minutes a month against 2,000 free (the free allowance is $12 at $0.006 a minute). Running every 10 minutes would need about 4,400.
**Considered.** 10-minute runs (over the free allowance); 24-minute runs (1,824 minutes, too close to the limit); a 70-minute chain (loses pairs whenever a run is late).
**Cost if wrong.** The delay model is assumed, not measured. If real delays are long the pair rate drops; if runs exceed 60 s they cost 2 minutes and the allowance is exceeded. Both are visible in the Actions tab within a day.

## D31 · 2026-12-21 09:05 · Make the collector idempotent and keep the archive layout compatible
**Decision.** A snapshot is stored only if its source time is newer than the latest stored one for that city; nothing is overwritten or deleted; a failed city is skipped (the fetch retries three times first) and the run fails only if all five fail. Files are stored under a date folder because GitHub lists 3,000 entries per directory as a limit. The run checks out only five tiny `latest.txt` files so the growing archive is not downloaded each time. A second manual run confirmed this: four cities `unchanged`, one new snapshot stored.
**Why.** Re-runs, overlapping runs and stale feeds must never create duplicates or older readings, and the pair rule breaks on older readings.
**Considered.** Storing one file per snapshot in one folder (hits the directory limit in about 50 days); a full checkout every run (slower and grows with the archive).
**Cost if wrong.** If `latest.txt` is lost the collector falls back to scanning the checked-out folders and could re-store a snapshot already in a month not checked out; the local pull script ignores existing files, so the cost is a duplicate file, not corrupt data.

## D32 · 2026-12-21 09:08 · Keep collected data private and do not pull it into the real archive yet
**Decision.** The data stays private. The feed's pages say "Each source keeps its owner's terms", state no licence, and say nothing about redistribution or storage; they ask users needing bulk data or sustained volume to "get in touch instead of scraping". An e-mail to the maintainer is drafted, not sent. A safe pull script (never overwrites or deletes) was tested on a copy of the archive only; the real archive was not touched.
**Why.** Pulling now adds only a handful of snapshots, and merged cloud and local snapshots would leave `archive()` feeding the trainer only the newest 167 frames (about 67 hours), which gives fewer than the 72 pairs the gate needs. That limit is in tracked code and is the owner's call.
**Considered.** Pulling immediately (little gain, creates the 167-frame problem); raising the 167 limit myself (a tracked-file change outside this task).
**Cost if wrong.** The local summaries do not show the cloud snapshots until the owner runs the pull.

## D33 · 2026-12-21 09:09 · Publish the final detector figures on their own page, with the simulation limits next to them
**Decision.** Add a "Catching sudden avoidance" page with the final head-to-head tables (miss rate, delay, false alarms, threshold sweep), say first that it is a simulation with a binomial share model and a step change, and say that the threshold was set by false-alarm rate. Include the threshold-7 failure as a result, not a footnote. Do not call the false-alarm rates matched, and do not quote the old review's different miss rate for the old monitor (its horizon and warm-up differ from this table). A build test pins the numbers to the final note.
**Why.** The figures are now final and reviewed, so the earlier decision to keep them out (D19) no longer applies. A detector result is easy to over-read: the old rule's 100% miss at 15 choices is "it can never alert", not "it is slow", and its 0.01 false alarms at 40 choices is a side effect of the same property that makes it miss.
**Considered.** Putting the tables in the findings page only (rejected: too long for a summary); leaving out the failed threshold (rejected: it is the reason 8 is trusted).
**Cost if wrong.** The numbers are for riders who choose independently and a share that jumps once; real data may behave differently. The page says so and marks the real-rider claim unproven. The new detector is not in the lab, which still runs the old rule, and the page states that.

## D34 · 2026-12-21 09:09 · Add a forecasting-evidence page with the 13-day limits first, and embed seven plots
**Decision.** New page summarising report 14: ST-Mamba is the best single model, the risk head is the best and best-calibrated alert, the model chooser is mostly a clock, soft blending equals a fixed blend, the residual corrector is mixed. The limits (one 13-day window, one seed, optimistic intervals from 13 day-blocks, epoch chosen on the same block, sealed test block untouched, stackers fit on validation) are the second section, before any result. Seven METR-LA plots are copied into `public/figures/` with written alt text. The gate ROC figure with the cut-off title is left out. PEMS-BAY is mentioned only as a replication of the classical-model findings.
**Why.** The owner asked for the evaluation to be visible, and the numbers are now final. Real-data results are the strongest evidence in the project, so they are where over-claiming would be most tempting.
**Considered.** Embedding all 19 figures (rejected: 11 are PEMS-BAY or repeats, and the page would become a gallery); quoting only the favourable ST-Mamba numbers (rejected: the selector and corrector findings are the ones that change the design).
**Cost if wrong.** About 1.8 MB of images added to the site. If a later run on the sealed test block disagrees, the page, the evidence rows and the findings section all need the new numbers; the page names the test block as the missing step.

## D35 · 2026-12-21 09:09 · Show the flagship design as a layered table, every layer 'proposed, not built' except the allocator
**Decision.** Add to the architecture page a section on what replaces "XGBoost chooses the route": allocator splitting, a risk head for alerts and an optional soft combiner, with a status for each layer and the adoption rule for the combiner. Add three rows to the evidence ledger for the chooser, the whole stack and class and slope features. The splitting primitives (seeded assignment, damping, share floor, herding index) are described as written on a review branch and not used by the allocator endpoint; the plan-19 experiments are described as planned, with no result yet. A test checks that each layer row says proposed or that the allocator exists.
**Why.** The coordinator's design was assessed against the real-data evidence (report 18). The design is sensible but none of it runs; labelling the forecaster layer "proposed" while a model checkpoint exists could mislead the other way, so the row notes that the models exist as research checkpoints on Los Angeles data and are not a served system.
**Considered.** Describing the stack in prose only (rejected: status per layer is the point); marking ST-Mamba and the risk head "built" (rejected: they are not wired to anything an Indian user can run).
**Cost if wrong.** If the plan-19 work lands before the site is next updated, the Splitter row understates what exists. The log entry for that work should update this page.
## D36 · 2026-12-21 09:21 · Stop quoting 0.18% against softmax riders as a standalone result
**Decision.** Anywhere the project states the saving of coordination over softmax ("logit") riders, state it as a range across rider temperature, not as the single 0.18% figure. In the delay scenario the saving is +5.2% at a temperature of 5 s, +2.8% at 10 s, +0.18% at 30 s, −0.05% at 60 s, +0.06% at 120 s and +0.16% at 300 s (simulated, 40 seeds). In the no-incident and shift scenarios it stays positive at every temperature (0.84–3.44% and 1.32–2.49%).
**Why.** The 30 s temperature was an assumption with no real-data calibration. Sweeping it showed the delay-scenario saving sits in a flat region between about 30 s and 300 s, where coordination and softmax riders are essentially tied, and changes sign at 60 s. A single 0.18% would look more precise than it is.
**Considered.** Keeping 0.18% with a footnote (rejected: it is the number people remember); dropping the softmax comparison (rejected: it is still the fairest baseline we have, and the other two scenarios stay positive).
**Cost if wrong.** If real riders turn out to be very sensitive to travel time (small temperature), coordination looks better than the range suggests. If riders are close to indifferent, coordination adds little in an incident. Either way the real value needs rider choice data, which we do not have.

## D37 · 2026-12-21 09:24 · Show the saving over softmax riders as a six-temperature table, and call the 30 s figure a tie
**Decision.** Every page that quoted 0.18% now says it is at an assumed 30 s temperature, that it lies in a flat region where coordination and softmax riders are essentially tied (−0.05% at 60 s, +0.06% at 120 s, +0.16% at 300 s), and that the saving is large only if riders react very sharply to travel time (2.8% at 10 s, 5.2% at 5 s). The full table (delay, usual traffic, clear-road shift) is on "What we found" and the Route lab page; the evidence ledger has a new row for it; the lab's detail text, the home page, the glossary and the architecture page were changed to match. The 9.09% against everyone-on-the-fastest-route stays, still described as a herd by construction. We state no trend between the six points.
**Why.** Decision D36 and note 22: the single number was the lowest point of a curve that changes sign. I re-ran the sweep on the site's own code (patching the temperature default) and got every cell of the note, including the win counts (40, 40, 35, 15, 24, 32 of 40), so the table is verified here, not copied.
**Considered.** Keeping 0.18% with a footnote (rejected, as in D36); putting the bootstrap intervals in the table (rejected: they cover seed variation only and would suggest more certainty than the assumptions allow, so the text says what they cover); moving the table to its own page (rejected: it is the answer to the page's headline question).
**Cost if wrong.** If real riders are close to indifferent between routes, the table understates how little coordination adds in an incident; if they are very sharp, it understates the gain. Either way the real temperature is unmeasured and the site says so.

## D38 · 2026-12-21 09:58 · Report the cloud schedule as unproven until a scheduled run appears
**Decision.** State plainly that the cloud collector has been proven only through manual runs. No scheduled run had started 54 minutes after the schedule was pushed, although two slots had passed. The ETAs that rely on the cloud collector are conditional on it.
**Why.** GitHub documents that scheduled runs can be delayed or dropped, and a new schedule often waits before its first run, but a claim of "collecting every 36 minutes" should wait for evidence. The local collector keeps running meanwhile, so no collection is lost by waiting.
**Considered.** Adding a second trigger or a loop from the laptop to force runs (not done: it would change the design on a guess; the owner can decide after checking the Actions tab).
**Cost if wrong.** If the schedule never fires, the night day-part stays uncovered until the owner switches to a manual or alternative trigger.

## D39 · 2026-12-21 14:22 · [site] Take only the style and structure of the owner's reference essay, and build it as plain markdown blocks
**Decision.** From the four screenshots the owner supplied we took the structure only: a monospace title with a coloured `#`, a small status line, a `tl;dr`, plain-language definitions in bold, boxed asides, a drawn figure, then the real data or code beside it. No text, drawing, name or link from that essay is used. The pieces are new markdown directives (`::tldr`, `:::callout`, `::figure`, `:::annotated`) that need no React, so they can move to another renderer unchanged.
**Why.** The owner asked for sections "like these images", and later said the whole site will be rewritten in Koa, Svelte and Bun. Directives in markdown plus standalone SVG files survive that move; components written for one framework do not.
**Considered.** A React component per block (rejected: lost in the rewrite); copying the reference's wording or drawings (rejected: not ours).
**Cost if wrong.** The directive syntax is ours, so the new renderer must reimplement it. The report lists each directive with its syntax and the tests that pin its behaviour.

## D40 · 2026-12-21 14:22 · [site] Keep the existing hand-drawn figure generator and draw the new figures as standalone SVG files
**Decision.** Seven new figures were added to `scripts/make-diagrams.mjs` and written to `src/diagrams/*.svg` (the same place as the nine existing ones): everyone-fastest versus spread, the share-assignment strip, the detector schematic, the layered stack, the temperature bars, the collection pipeline and the pairs-by-time-of-day bars. They use only SVG, a displacement filter for the wobble and the bundled Patrick Hand font. Where a figure carries numbers, the numbers are constants in the script that a test compares with the page tables or the data file; the detector figure says "schematic, not data" in the picture itself and the stack figure marks every layer except the allocator "proposed".
**Why.** The generator already existed and is deterministic (the old figures came out byte-for-byte unchanged), so the style stays consistent. Patrick Hand is listed as OFL-1.1 by the npm registry, was already bundled and makes no external request; its licence is now noted in `src/app/fonts/LICENSES.md`.
**Considered.** Hand-editing SVG files (rejected: not reproducible); a chart library (rejected: not hand-drawn and adds a dependency); a raster image (rejected: no text alternative inside, and heavier).
**Cost if wrong.** The wobble depends on the browser's SVG filter support. Without it the lines are straight but still readable. The licence statement rests on the registry's metadata, not on a reading of each font's own licence file.

## D41 · 2026-12-21 14:22 · [site, process] Turn the decision log into a filterable table with themes, summaries and a unique-number check
**Decision.** The Decision log page is now a table: stable anchor per entry (`#D36`), date, title, a one-line summary (the first sentence of "Decision", at most 220 characters), the cost if wrong in its own column, and the full entry folded under it. A CSS-only radio filter picks a theme: data, detector, routing, forecasting, site or process. Themes for D01 to D38 are in `content/data/decision-themes.json`; a new entry puts `[theme, theme]` at the start of its title, and anything else falls back to keyword rules and then "process". Old entries' text is untouched. The page hides a personal account name and local paths when rendering, and the build now fails if decision numbers are duplicated or out of order.
**Why.** The owner wants the decision log to be the spine of the guide. Two agents once wrote D33 at the same moment; a duplicate should stop the build, not be found by a reader. The log is written for the team, but the page is public, so a private repository's owner-qualified name should not appear on it.
**Considered.** Editing old entries to add tags (rejected: the log is append-only); a script-based filter (rejected: the radio version works without script and from the keyboard); dropping the redaction and editing D29 (rejected: rewrites history).
**Cost if wrong.** The hand-made theme table can disagree with a reader's idea of a theme; the filter needs a browser that supports `:has()` and otherwise shows every row. The redaction rules are a short list, so a new kind of private detail would pass until a rule is added.

## D42 · 2026-12-21 14:22 · [site] Give every essay a checklist the build enforces, and end each with what we are not claiming
**Decision.** A page marked `kind: essay` fails the build unless it opens with `::tldr`, has a written date, a status, a list of decisions, at least one drawn `::figure` with real alt text, and ends with a `:::callout claim` block ("What we are not claiming") as its last section. Every narrative page also gets a "Decisions behind this page" box listing its decision numbers as links, and a build error if a number is not in `decision.md`. Four essays were written to this pattern, plus an essays hub linked from the home page and the header.
**Why.** The owner asked for the decision log to be the spine of the guide and for honest caveats to be boxed. A rule the build enforces cannot be forgotten on the fifth essay.
**Considered.** Style guidance only (rejected: nobody checks it); one big essay page (rejected: each essay answers one question).
**Cost if wrong.** Rigid pages. If a future essay does not fit (for example one with no figure), the checklist has to be edited, which is a visible decision.

## D43 · 2026-12-21 14:22 · [site, routing] Correct the statements that the detector, splitting code and collector fix are on a review branch, and stop quoting +11% for uncoordinated apps
**Decision.** The review branch has been merged, so six pages that said "on a review branch" now say what is true: the CUSUM detector and the comparison are in the code but the Route lab replay still uses the old rule; the splitting helpers are in `controllers/splitting.py` but nothing calls them yet; the collector fix is merged and the cloud collector is proven only by manual runs. The evidence ledger and findings no longer quote +11% for eight independent apps as a size. Note 21 re-ran the idea in the repository and found +47% to +202% in two other toys, and says not to quote any of them as a general figure; the pages now give the direction and the re-run table and say the size does not carry over. The first essay also shows a real replay window in which the softmax riders did better than the coordinator, with the whole-run totals beside it.
**Why.** A page that says a thing is "not merged" after it was merged is wrong in the safe direction but still wrong. The +11% was a toy figure that a later re-run in the same repository did not reproduce. The single window is a real record and shows that one window can mislead, which is the point of the essay on baselines.
**Considered.** Leaving the old wording until the lab is changed (rejected: it misdescribes the code); hiding the window where the coordinator did worse (rejected: it is the honest example).
**Cost if wrong.** If the lab starts using the new detector or the allocator endpoint starts calling the splitting helpers, these pages need a second pass; the report lists which.

## D44 · 2026-12-21 14:22 · [site] Keep everything framework-neutral because the site will be rewritten in Koa, Svelte and Bun
**Decision.** After the owner said the whole site will be rewritten in Koa, Svelte and Bun, no further effort went into React or Astryx-specific polish. Everything new is markdown with `::directive` blocks, standalone SVG files, JSON data files and tests that read files and strings. The only code tied to the current framework is the small set of components that print the title block, the navigation and the page body. The report ends with a list of what the rewrite must carry over.
**Why.** Work on a design system that is about to be replaced is wasted; content, figures, data files and tests are what survive.
**Considered.** Waiting for the rewrite before writing the essays (rejected: the content is what the owner wanted first); building the new blocks as Svelte components now (rejected: the framework has not been chosen in code yet).
**Cost if wrong.** If the rewrite does not happen, the directive renderer is still a perfectly good renderer for this site. The current checks (site tests, production builds with and without the base path, the Astryx doctor) stay green, so nothing is lost.
## D45 · 2026-12-21 14:25 · Rewrite the website on Bun, Svelte and Koa, and keep the Python service
**Decision.** Rebuild the guide, the trip planner and the Route lab as one app: Svelte 5 with SvelteKit (static output) for the pages, Koa running on Bun for local serving and two small data endpoints, and a reverse proxy to the existing Python service for everything that needs the planner, the allocator or the city archive. The Python code is not rewritten. The markdown renderer, the content, the figures and the tests that pin every quoted number move over unchanged.
**Why.** The owner asked for the whole website to be rewritten in Koa, Svelte and Bun. The graph, allocator and archive code is Python and has no reason to move, so Koa fronts it. Static output keeps the GitHub Pages deployment working with a base path.
**Considered.** Rewriting the Python service in TypeScript (rejected: large risk, no benefit, the replay's numbers are pinned against the Python code); plain Svelte with Vite and a hand-written prerender script (kept as the fallback if the static adapter fails under Bun); keeping the Astryx design system (rejected: it is React-only; its accessibility checks are replaced by explicit build-time checks).
**Cost if wrong.** The Astryx components and its doctor check are gone, so accessibility is only as good as the checks we write. Two stacks exist until the swap task lands. Nothing is deployed or pushed, so the live sites are unaffected.

## D46 · 2026-12-21 14:52 · [site] Build the visual pages from markdown directives and a build-time SVG chart generator, not a chart library
**Decision.** Five new directives (`:::metrics` stat cards, `::chart` charts from JSON specs in `content/data/charts/`, `:::compare` panels, `:::steps` pipeline strips, `:::matrix` evidence tables with coloured status cells) render to plain HTML and inline SVG at build time. The chart generator (`src/lib/charts.ts`, about 250 lines, no dependency) draws six forms: horizontal and vertical bars, line and sparkline, dot plot with intervals, small multiples and a heat strip. Each chart has a `<title>`, a `<desc>` of at least 40 characters, a tooltip per mark, a status chip, a source link and a folded "Show the numbers" table. Colours are CSS roles (`--viz-*`), so a theme changes them in one place.
**Why.** The owner asked for "more and more visual things, less simple text, add metrics". The site is being moved to Svelte, Koa and Bun, so anything tied to React or a browser chart library would be lost; strings produced at build time move unchanged. A chart drawn at build time also needs no script and makes no request.
**Considered.** A chart library such as a D3 or Vega build step (rejected: a dependency and a runtime for a few static charts); raster images (rejected: no text alternative and blurry on phones); React components (rejected: lost in the rewrite).
**Cost if wrong.** Our generator is small and has only the six forms; a new kind of chart means code. Interactivity is limited to native tooltips and the table view.

## D47 · 2026-12-21 14:52 · [site, process] Every number in a chart or a metric card must be pinned to the file that reports it, or the build fails
**Decision.** `content/data/numbers.json` lists each number the charts and metric cards show, the file it comes from (a research note, a test, the code or the data-status record) and the exact text it appears in. The build refuses a chart or a card that shows a number missing from that list, and a test checks every listed text against its source file (derived numbers such as `0.61 − 0.29` are checked as arithmetic). Four sources (reports 14, 15 and 18) exist only in the main checkout's untracked research folder; their entries are marked `untracked` and are checked only when `NUMBERS_SOURCE_ROOT` points at that folder's repository root.
**Why.** The site's value is that it does not overclaim. A visual page multiplies the number of quoted figures, and a chart can carry a wrong number more convincingly than a sentence.
**Considered.** Checking only the existing page tables (rejected: charts would be unchecked); committing the untracked reports (rejected: report 15 names a private repository and local paths, and those reports were left untracked on purpose).
**Cost if wrong.** Adding a number takes one more step. In a clean checkout the untracked entries are skipped, so a typo in them is caught only where the reports exist.

## D48 · 2026-12-21 14:52 · [site] Make the owner's own statement the home page tl;dr, with an evidence chip on every claim
**Decision.** The home page now opens with the owner's problem statement, rewritten cleanly in their voice and keeping every idea: ride and map apps (Ola, Uber, Rapido, Google Maps) as examples of where the idea would live, the butterfly effect, the model that picks up patterns such as signal timing without being told, noticing when everyone suddenly avoids path B, the bottleneck problem of choosing a node without piling everyone onto it, and AI to solve it. Each claim carries its status: the apps are not connected; the allocator is simulated; signal-timing learning is unproven; the detector is simulated. "Traditional methods are incapable" became what was actually compared: our CUSUM detector against our older threshold rule, in simulation, not in production.
**Why.** The owner asked for their statement to be the tl;dr. The guide's rule is that no number or claim appears without its scope, and the statement contains claims the evidence does not support as written.
**Considered.** Quoting the statement verbatim (rejected: it would assert unproven claims on the front page); leaving it off the home page (rejected: the owner asked for it).
**Cost if wrong.** If the owner wants the stronger wording, the chips can be argued with in the evidence ledger, where every one is sourced.

## D49 · 2026-12-21 14:52 · [site] Add five pages (Big picture, Scoreboard, Model ladder, Herding and the bottleneck problem, Roadmap) and lead every page with a tl;dr and a metric row
**Decision.** The guide grows from 21 to 26 pages. "Big picture" draws the owner's idea as a chain (city, riders, apps, coordinator, allocator, detector) and the butterfly effect. "Scoreboard" puts every headline metric with its status and interval in one place. "Model ladder" shows the real METR-LA comparison (error, alert ROC, onset precision, calibration, the combiner ladder) and which model wins which job. "Herding" covers blind, shared-ledger and central allocation with k providers and labels the toy's assumptions. "Roadmap" says what is built, what is next and what is not claimed. All existing URLs keep working; only the reading order numbers changed.
**Why.** The owner asked for these subjects and for visuals first. The Scoreboard answers "what are the numbers" without reading five pages.
**Considered.** Folding the new subjects into the old pages (rejected: findings and evidence were already long); dropping the essays (rejected: the owner asked to keep them).
**Cost if wrong.** More pages to keep in step; the pinned-number tests and the reading-order test catch a missing link or a changed number.

## D50 · 2026-12-21 14:52 · [data, site] Refresh the data-status snapshot to 14:40 IST and report the collector's gap and the still-silent cloud schedule
**Decision.** `content/data/data-status.json` was regenerated with `python -m india.status_snapshot` from the saved archive at 14:40 IST: Bengaluru 16, Chennai 19, Delhi 19, Hyderabad 19, Mumbai 20 usable pairs (tier 1 everywhere, five distinct days, no pair from 00:00 to 06:00 IST). The local collector's log shows a gap from about 09:55 to 14:35 IST with name-resolution failures (a DNS outage), after which all five cities were collected again between 14:35 and 14:38 IST. The cloud collector's run list at 14:40 IST still shows only the three manual runs of the morning: no scheduled run has fired about five hours after the schedule was pushed. The Bengaluru record, the day-parts figure and the collection essay were updated with the snapshot, as their tests require.
**Why.** The brief asked for the real current coverage; the 08:56 snapshot was stale. The gap matters because a usable pair needs two snapshots 60 to 80 minutes apart with nothing missing between them, so the outage cost pairs.
**Considered.** Keeping the 08:56 numbers and adding a note (rejected: the page exists to show the current count).
**Cost if wrong.** The numbers change again within the hour; the page says when they were taken.

## D51 · 2026-12-21 14:52 · [site] Remove the footer link that names a GitHub account
**Decision.** The guide footer no longer links to the repository with its account name. The OpenStreetMap attribution stays.
**Why.** The rule for every page is that no owner name, e-mail, GitHub account name, private repository name or local path appears; the footer is on every page. The previous report listed this link as the one known exception.
**Considered.** Keeping it as a convenience (rejected: it breaks the rule on every page).
**Cost if wrong.** Readers of the published guide lose a one-click link to the source; the owner can add it back as a deliberate choice.

## D52 · 2026-12-21 14:52 · [site] Keep the guide light-only, and make chart colours roles a future dark theme can swap
**Decision.** No dark theme was added. Chart and status-cell colours are CSS custom properties (`--viz-main`, `--viz-accent`, `--viz-muted`, `--mx-*`), every coloured mark also carries a word or a label, and the heat strip marks zero with a hatch, not only a colour.
**Why.** The site has no dark theme, and adding one is a site-wide design change better made once in the Svelte rewrite. Charts that rely on colour alone would fail colour-blind readers and print.
**Considered.** A `prefers-color-scheme` block for the charts only (rejected: dark charts on a white page).
**Cost if wrong.** Readers who prefer dark mode get a light page, as today.

## D53 · 2026-12-21 19:32 · [site] Add numeric chart types, MathML formulas and walkthroughs to the build-time toolkit
**Decision.** `src/lib/charts.ts` gains five forms (an `xy` curve chart with bands, log axes, step curves and reference lines; a labelled `scatter` with an optional path; `dumbbell`; grouped or stacked `bars`; an annotated `timeline`) and a diverging `heat`. `src/lib/math.ts` compiles a small TeX subset to MathML for a new `:::math` block and inline `\( … \)`. A `:::walkthrough` block puts a diagram with numbered markers beside a numbered list, and the build fails unless the numbers match one to one.
**Why.** The technical pages need ROC, precision-recall, reliability and error curves, detector traces and formulas. Native MathML and build-time SVG strings need no script, font or request and move unchanged to the Svelte rewrite; a diagram whose markers must match its text keeps figure and explanation in step.
**Considered.** A maths library such as KaTeX or MathJax (rejected: a runtime or a font, and the formulas are few); raster plots from the research folder (rejected: no text alternative, some have cut-off titles); free-text figure captions (rejected: they drift from the figure).
**Cost if wrong.** The TeX subset is small: an unsupported command fails the build and needs code. MathML rendering differs slightly between browsers.

## D54 · 2026-12-21 19:32 · [site, data] Generate the technical chart data from the repository's own code and the evaluation caches, never by hand
**Decision.** `nito-zenin/tools/export_technical_data.py` writes the CUSUM trace, delay distribution and threshold sweep, the allocator trace, the worked examples, the model facts and the API examples (`sim`, from the controllers, the model code and an in-process test client), the ROC, precision-recall, reliability and error-band curves (`eval`, from the saved METR-LA evaluation caches) and the collection timeline (`status`, from the archive's file names). Each spec carries a provenance block; the registry lists it with the command, and tests re-check its key values against the research notes (for example the threshold sweep against note 11).
**Why.** Curves have hundreds of points that cannot be pinned one by one, and copying them by hand would invite drift. Re-running the code that produced the notes gives the same numbers and a way to refresh them.
**Considered.** Pinning every point in the registry (rejected: thousands of entries that say nothing); embedding the research PNGs (rejected, as in D53).
**Cost if wrong.** A change to the controllers changes the curves only when someone re-runs the tool; the checks catch a drift in the values the notes report, not in every point.

## D55 · 2026-12-21 19:32 · [site] Organise the guide by how the program is built, and keep every old address working
**Decision.** The guide is regrouped into Start here, How it is built (program map, request lifecycle, allocator, detector, forecaster and model ladder, herding), Data (collection, schema), Serving (API reference, planner and Route lab, inference cost), Evidence (claims ledger, reproduce), Why (rationale, roadmap, engineering journal) and Reference. Fourteen pages were merged into these; each old address still builds a short page that links and refreshes to the page now holding its content.
**Why.** The earlier essays and help pages told the story twice and the program's structure not at all. A reader who wants to know how a rider becomes a route, or how a snapshot becomes a training pair, now finds one page with the diagram and the code names.
**Considered.** Keeping the essays as a separate group (rejected: they repeated the evidence pages); deleting the old addresses (rejected: links in notes and messages would break).
**Cost if wrong.** Readers who liked the narrative essays find their content split across technical pages; the moved pages keep the links alive, not the prose.

## D56 · 2026-12-21 19:32 · [site] Explain design decisions on a rationale page and keep the full log as an engineering journal
**Decision.** A new page, "Why we built it this way", explains the main engineering choices as cards (problem, options, choice, evidence with its status, cost if wrong, decision links). The decision log stays, renamed Engineering journal, and folds the entries about how the work was run. Which entries are design and which are process lives in `content/data/decision-kinds.json`, keyed by number, so `decision.md` is not edited; an entry without a kind fails the build. Private names stay redacted when rendering.
**Why.** The log records everything in the order it happened, including branch and restart choices; a reader asking why the system looks the way it does needs the dozen decisions that shaped it, with their evidence.
**Considered.** Tagging kinds inside `decision.md` titles (rejected: it rewrites old entries); dropping process entries from the site (rejected: the journal is the audit trail).
**Cost if wrong.** The rationale page is curated, so it can lag the log; every card links its entries, and the journal is complete.

## D57 · 2026-12-21 19:32 · [site] Enforce a text-light rule: at most 120 words of prose between two visuals
**Decision.** A test counts the words of consecutive paragraphs and lists between two visual blocks on every page and fails above 120. Every page opens with a tl;dr and metric cards and has a figure on its first screen; walkthroughs are used for the program map, the request lifecycle, the allocator, the detector, the data pipeline and the model internals.
**Why.** Long prose hid the structure of the program; a figure with a short numbered explanation is quicker to check and harder to overclaim in.
**Considered.** A style note without a test (rejected: it drifts); a lower limit (rejected: some caveats need a paragraph).
**Cost if wrong.** Some explanations are split into lists or tables where a paragraph would read better.

## D58 · 2026-12-21 19:32 · [data, site] Refresh the data status to 19:22 IST and show the collection timeline from the archive's file names
**Decision.** `content/data/data-status.json` was regenerated with `india.status_snapshot` from the local archive at 19:22 IST: 46 to 48 snapshots and 20 to 24 usable pairs per city, Mumbai at tier 2, still no night pairs. A timeline chart of when each city was collected is generated from the snapshot file names only (no feed content), split where two snapshots are more than 80 minutes apart.
**Why.** The pages describe the data pipeline in detail; the counts beside it should be today's. The timeline shows the night gaps that the counts only imply.
**Considered.** Leaving the 14:40 snapshot (rejected: stale by five hours); adding the cloud collector's snapshots (rejected: they are kept private, D32).
**Cost if wrong.** The counts are a snapshot and age; the page states the time.

## D59 · 2026-12-21 19:32 · [site] Let the guide document the training-data path and the planner's API, with private names kept out
**Decision.** The rule that the guide ships no training-infrastructure or API-reference page is lifted. The data pages name the notebook platform where the models are trained, and an API reference documents every endpoint of `nito-zenin/web/server.py` with responses recorded in-process from the repository's test fixture. Account names, private repository names and local paths remain forbidden on every page, and a test checks it.
**Why.** The technical pages explain how data becomes a model and how the planner answers; leaving out the training step and the API would leave the diagrams unexplained.
**Considered.** Keeping the old rule and describing the training step without naming it (rejected: vaguer and no safer).
**Cost if wrong.** Documented endpoints become a promise; the reference says they are a local, unauthenticated development API.

## D60 · 2026-12-22 00:30 · [data] Refresh the data pages to 00:23 IST and pin collector events to an operations record
**Decision.** `data-status.json` and the collection timeline were regenerated from the archive with `india.status_snapshot` and the export tool, which only read the archive: 49 to 52 snapshots and 21 to 25 pairs per city, tiers 1 and 2, still no night pair. The events that no file in the archive records were entered in `nito-zenin/content/data/collection-log.json` and pinned from there: the three scheduled cloud runs (16:41, 17:20, 18:56 IST), the merge of 22 cloud frames at 19:20 IST, and the local restart at 00:18 IST. The cloud schedule is now reported as fired, and as far below the planned 40 runs a day.
**Why.** The pages said the schedule had not fired, which is no longer true. Frames record their times but not their collector, so the run times are cross-checked against frames collected at 16:41, 17:20 and 18:57 IST rather than proven by them.
**Considered.** Hand-typing the new counts (rejected: the status tool exists and the test compares the page with its output); leaving the schedule as unproven (rejected: three runs are on record).
**Cost if wrong.** If a merged frame came from the laptop rather than the cloud, the cloud run count is overstated by the operations record; the page states only what the record says.

## D61 · 2026-12-22 01:05 · [data] Describe the cloud schedule as a request, and its fired runs as the measurement
**Decision.** Every page and diagram that said the cloud job "runs every 36 minutes" now says the cron asks for a run about every 36 minutes (assumed) and that GitHub fired 3 scheduled runs in the first 10 hours (measured), with gaps of 39 and 96 minutes, so the cloud alone produced no 60 to 80 minute pair. The simulated "about 16 pairs a day" is labelled as what the schedule would give if it fired on time.
**Why.** A cron line is a request to a free scheduler that may delay or drop runs; the record shows it did.
**Considered.** Keeping "every 36 minutes" with a footnote (rejected: the headline would still overstate it).
**Cost if wrong.** If later days fire closer to the request, the pages understate the cloud collector until refreshed.

## D62 · 2026-12-22 10:05 · [site] Replace the Next and Vite sites with one Koa, Svelte and Bun app and remove the old stack
**Decision.** `nito-zenin/` is now a single Bun workspace: a Koa server, SvelteKit pages built to static files, and the redesigned guide, planner and Route lab. The Python service (`nito-zenin/web/server.py`, `coordination.py`, the replay and allocator code) stays Python and Koa proxies `/api` to it. The Next, Astryx and Vite sources were deleted in their own commit after the new build passed the same page, number, CSP and overflow checks, and the Pages workflow now builds with Bun and publishes `nito-zenin/build`. The standalone copies under `docs/nito-zenin/` and the repository-root `web/` are left for a separate cleanup.
**Why.** Two front ends, two test runners and a design system that the guide no longer used were more to maintain than the one app that replaces them, and the strict content security policy (no inline scripts except a few pinned, hashed ones) only holds if one server sends it.
**Considered.** Rewriting the Python service in TypeScript (rejected: the graph, allocator and archive code gain nothing from it); keeping the Next guide beside the new app until the next release (rejected: two sources of truth for every page); relaxing the policy to ease the move (rejected: a blank page under a strict policy is a bug to fix, not a setting).
**Cost if wrong.** The guide's build now needs Bun and Node 22.17 or later, and the planner and Route lab's Python mode need a Python host that GitHub Pages does not give; reverting the removal commit restores the old sources.

## D63 · 2026-12-21 16:30 · [site] Add a technical-depth pass: ROC, PR, reliability and horizon charts, labelled technical diagrams and reference pages
**Decision.** The guide gets ROC, precision-recall, reliability and error-against-horizon charts, labelled technical diagrams, and reference pages for the algorithms, the math, the model internals, the data schema, the API, the inference cost and how to reproduce the results. A curve is drawn only from a saved output or from a CPU re-run that takes under 10 minutes; otherwise the page says the curve was not produced.
**Why.** A technical reader needs the curves, the schema and the costs behind the claims, and a curve that cannot be reproduced should not look like a measurement.
**Cost if wrong.** One extra content pass to trim or relabel what turns out to be unreproducible.

## D64 · 2026-12-21 · [site] Redesign the content so text and diagram explain each other, and lead with the design rationale
**Decision.** Every page is rewritten with the look unchanged. A `::walkthrough` block ties numbered markers in a diagram to the sentences that explain them, and the build fails when the markers do not match. "Why we built it this way" (design-rationale cards) replaces the process-style log as the main decisions page, and the full journal stays as an appendix.
**Why.** So that a diagram and its explanation can be read together, and so the main decisions page gives the design rationale rather than the order in which the work happened.
**Cost if wrong.** A re-sync of the content to the old structure.

## D65 · 2026-12-21 19:20 · [data] Merge the cloud snapshots into the local archive, additively
**Decision.** Frames collected by the cloud runs are merged into the local archive after a tar backup of the archive, and under the collector's lock so the local collector cannot write at the same time. The merge only adds files; it never overwrites or removes one.
**Why.** The laptop cannot cover the night (D28), so the cloud frames have to sit in the same archive that the pair counts are computed from.
**Cost if wrong.** Restore the backup tar.

## D66 · 2026-12-21 · [process] Remove finished worktrees and the unused Vercel CLI install from the outer folder
**Decision.** The finished worktrees and the unused Vercel CLI install were removed from the outer folder. Their branches are kept, and the task ledgers were copied to `research/2026-12-20/sdd-ledgers` first.
**Why.** The worktrees were finished and the Vercel CLI install was unused.
**Cost if wrong.** `git worktree add` brings a worktree back; `bun install` restores `node_modules`.

## D67 · 2026-12-22 00:18 · [process] Restart the local watcher under a sleep inhibitor, twice
**Decision.** The local watcher was restarted from the main checkout after the DNS outage killed it (00:18 IST) and again after a reboot (08:58 IST). Both times it runs under a sleep inhibitor. Closing the laptop lid still suspends it.
**Why.** Collection stopped twice, and a gap in the archive cannot be filled afterwards.
**Cost if wrong.** A gap in collection while the machine sleeps or the watcher is down.

## D68 · 2026-12-22 08:58 · [data] Pull the new cloud frames again, now that night runs exist
**Decision.** The cloud frames were pulled and merged again (D65's procedure). Bengaluru and Hyderabad now cover all five day-parts. The number of pairs barely moved, because the cloud runs are spaced irregularly and few frames fall 60 to 80 minutes apart.
**Why.** Night runs now exist, and the earlier pull predated them.
**Cost if wrong.** Restore the tar made before the merge.

## D69 · 2026-12-22 · [process] Fix all four Important review findings of the page-content task now, not later
**Decision.** The four Important findings from the review of the new stack (an unescaped chart tone, malformed SVG labels, provenance charts that skipped number pinning, and non-hermetic tests) were fixed in the new stack immediately, instead of leaving inherited bugs for a later pass. The default test run therefore pins fewer numbers than before, because entries whose source is an untracked report are skipped; CI sets `NUMBERS_SOURCE_ROOT` and `NUMBERS_SKIP_UNTRACKED` so tracked sources are still checked.
**Why.** They were found in review of the new stack, which is the one that ships, and they were inherited bugs, so leaving them would have carried them forward.
**Considered.** Leaving the inherited bugs for a later pass (not chosen).
**Cost if wrong.** Entries that point at untracked reports stay skipped in CI until the reports are tracked.

## D70 · 2026-12-22 11:15 · [site] Close the final-review findings: Pages fallback, endpoint redaction, a generated decision-log copy, CI filters, proxy redirects
**Decision.** (1) The Route lab treats a 404, a 405 or any reply that is not JSON as "the service is absent" and runs its labelled in-browser replay, because GitHub Pages answers the API path with an HTML 404; a JSON refusal (400, 422) is still an error. The overflow check now answers `/api/` with that 404 page under `--base`, and fails if the lab shows an error instead of the fallback. (2) Koa's `/api/decisions` is kept, since removing it means rewriting its tests and no page calls it, and now applies the same redaction as the rendered log. (3) The copy of the decision log under `content/generated/` is generated from the root file by the build, the tests and `bun run check`, so it is no longer tracked and is git-ignored; a whole-tree test fails if a tracked file other than `decision.md` names the private collector repository or a machine path. (4) The Python workflow also runs for `site/**` and `nito-zenin/static/**`, and its coverage test fails when either entry is missing. (5) A `Location` header from the service is rewritten to a path on this server, or dropped when it points anywhere else. Entry D29 is left as written; rewording it is the owner's call.
**Why.** Each was a way for the published guide or the public repository to differ from what the README says: a lab that shows an error on Pages, an unredacted endpoint, a committed copy of a log that names a private repository, a test suite that skipped files it reads, and a redirect that gave away the service's address.
**Considered.** Removing `/api/decisions` (not chosen: nothing but its own tests calls it, but removing it means rewriting them); editing the earlier entry that names the private repository (not done: it needs the owner's yes).
**Cost if wrong.** A real 404 from the Python service for a missing route now shows as the labelled approximate replay instead of an error; and a checkout without the root `decision.md` cannot render the decision log, because there is no committed copy to fall back on.

## D71 · 2026-12-22 12:38 · [site] Publish the static documentation site on GitHub Pages, and keep the Koa, Svelte and Bun app as a local app
**Decision.** GitHub Pages now serves `deployment-documentation/site` (plain HTML generated by `deployment-documentation/build`), published by `.github/workflows/pages.yml`. The Koa, Svelte and Bun guide, planner and Route lab are no longer published: `.github/workflows/docs.yml` only tests, type-checks and builds them, including a build under a sub-path. Python tests check that every internal link of the documentation site resolves, that none starts at the site root (they would break under the Pages sub-path), and that no page or generator source names a person, an account, a private repository or a local path.
**Why.** The documentation site is self-contained (about 1.8 MB, self-hosted fonts, no remote scripts) and needs no server. The app's planner and lab need a Python service, so on Pages they only ever showed their offline state, and the app's guide duplicated what the documentation site now covers.
**Considered.** Publishing both, with the app under a sub-folder (not chosen: two sites to keep in step and a base path to carry for a guide that the documentation site replaces); publishing only the app (not chosen: the documentation site is the one meant to be the main documentation).
**Cost if wrong.** The app's guide pages are no longer on the public site; they remain in `nito-zenin/` and run locally. If the app is wanted on Pages again, its workflow needs an upload step and the `PLANNER_URL` variable.

## D72 · 2026-12-22 12:38 · [process] Merge the cleanup and rewrite branches, remove the extra checkouts, and redact the private repository name in the log
**Decision.** `cleanup-paperweight` and `rewrite-koa-svelte-bun` were merged into `main` with merge commits, the four extra working copies of the repository beside the main checkout were removed (their branches and the tags `legacy-sites-2026-12-20` and `pre-cleanup-20261221-1439` stay), and the private collector repository's name was replaced by a description in D29. The merge conflicts were in the root README, `scripts/preview_sites.py` and one test; the standalone sites they described no longer exist, so the preview script has one mode.
**Why.** The earlier entries left these for the owner's yes, and the owner then asked for the extra folders to go, the final version to stay and everything to be pushed. Changing one line of the log is the smallest way to keep a private name out of the tip of a public repository.
**Considered.** Rewriting the unpushed history to remove the name everywhere (not done: the name is already in the public history from an earlier push, so a rewrite would not take it back).
**Cost if wrong.** The name still appears in older commits; the earlier entry's original wording is in git history.

## D73 · 2026-12-23 17:15 · [site] Publish the SvelteKit website on GitHub Pages in place of the static documentation site
**Decision.** GitHub Pages now serves the app in `deployment-documentation/app`: a landing page, an interactive simulated city, a proof page that runs the allocator on two published test networks, and the documentation. `.github/workflows/pages.yml` builds it under `/nito--zenin` and publishes only if its type check and its link check pass. The build leaves a forwarding page at each address of the previous site. The previous site stays in `deployment-documentation/site`, unpublished.
**Why.** The owner chose this design. The text of the 13 technical pages carries over, apart from small fixes and a new note on Benchmarks that points to the proof page; the four brand pages are shorter and describe the new look. The check before publishing found and fixed a copy button that copied line numbers, chart labels that were cut off, doubled braces in two API examples, a "0.0 minutes" result when every bridge is shut, and a downloadable script whose Sioux Falls figures differed from the page because the two settled equal routes differently.
**Considered.** Replacing the files in `site/` with the built app (not chosen: built files in git are hard to review, and the previous site would be lost as a quick way back).
**Cost if wrong.** Publish `deployment-documentation/site` again by changing the path in the workflow. The two road networks are donated for academic research only, so a commercial use of the proof page needs other data.

## D74 · 2026-12-23 · [site] Delete the previous static site and its generator
**Decision.** `deployment-documentation/site`, `deployment-documentation/build` and the folder README are deleted. The SvelteKit app in `deployment-documentation/app` is the only documentation site in the repository, and the tests that checked the old pages went with them.
**Why.** The owner removed them: the app replaced them, and nothing published or built from them any more.
**Cost if wrong.** D73's way back is now git history: `git revert` of the merge, or the tag `site-v1`, brings the folders back.

## D75 · 2026-12-23 · [site] Show the trained model and the allocator on real street maps, and publish one recorded hour of METR-LA for it
**Decision.** On the landing page, the forecast bars become a map of Los Angeles that shows one hour as the trained ST-Mamba reads it, weighs it and forecasts it. The cost curve and the shared junction become six bridges of Ahmedabad, each trip alone and then all as one. `scripts/morning.py` writes the hour's speeds, the forecast and the attention weights to `morning.json`; the prepared dataset and the checkpoint stay out of the repository.
**Why.** The owner liked the street maps and not the charts. METR-LA is CC BY 4.0, so one hour can be published with credit. The hour, Thursday 24 May 2012 at 7:00, was picked because a jam forms in it, and the page says so and gives the error over all validation days beside it.
**Considered.** The Indian bus speeds for the same scene (not done: D32 keeps the feed data unpublished).
**Cost if wrong.** The hour is a validation hour and a chosen one, so it shows how the model works, not how well. In Ahmedabad only the streets are real: room, speeds and demand are assumed. Each scene is its own merge and can be reverted alone.

## D76 · 2026-12-23 · [site] Put the city and the proof on real street maps
**Decision.** The city page shows an evening rush in Kolkata on 1,632 real main roads instead of an invented grid. The proof page shows Anaheim and Sioux Falls as two live street maps; Sioux Falls was a wiring diagram before. Both pages use the allocator unchanged.
**Why.** The owner liked the street maps and not the schematic networks. Kolkata has everything the invented city had: a river, three crossings, a station, an office district and a stadium.
**Considered.** Smaller road capacities in Kolkata (not chosen: roads filled to 359% and the saving against one shared map reached 20%, far more than the project has shown elsewhere). With the chosen ones the busiest road is at 145% and the saving at 18:15 is 3.1%, and 1.1% against drivers who spread out by themselves.
**Cost if wrong.** Real streets can make a simulation look like a measurement. The page says "simulated, live" and that room, speeds and demand are assumed. The street under a Sioux Falls link is the best match found by the map builder, not part of the published dataset.

## D77 · 2026-12-23 · [app] A map app that runs on one computer: Python prepares, Next.js picks the way, Svelte and three.js show it
**Decision.** `/map` is a page of the site that asks a Next.js server on the same computer for a way. `india/streets.py` turns OpenStreetMap into one street file per city, `india/flow.py` puts the bus readings and the hourly forecast on the streets under each bus link, and `route-server/` searches with the time each street will take when the trip gets there. Ambulances and fire engines get the quickest way by that measure. Everyone else gets a way at most 20% slower than the quickest, chosen by the allocator so that trips do not pile up, and kept off a road from 3 minutes before to 3 minutes after an ambulance. `python scripts/map_app.py` starts all of it. The site is installed and built with Bun, also on GitHub.
**Why.** The owner asked for these tools and for a personal app that is not published. On one computer the measured bus speeds of D32 can be used as they are.
**Considered.** Routing in the browser with typical speeds (not chosen: without the forecast the ambulance way loses its point). The older trip planner as a base (not chosen: the owner wants nothing taken from it). MapLibre's own raised buildings (not chosen: they are shaded grey and hide streets and the way).
**Cost if wrong.** A bus is slower than a car and stops, and in Bengaluru buses cover 71% of the trunk roads by length, 29% of the secondary and almost none of the small streets. The rest get the median slowdown of their kind of road, so a way through small streets is the least certain and no arrival time has been checked on a real trip. The page says "not for real dispatch" in ambulance and fire mode. A public build must never have the page: `check:public` fails the deploy if the map, its server address or three.js is in it.

## D78 · 2026-12-23 · [app] Draw the real buildings of a city, in house colours, instead of two-ink boxes
**Decision.** `india/buildings.py` writes every building of a city to `output/buildings/`: its outline, height, what it is, and up to three names for its signs. Outlines, uses and names come from Overture Maps, heights from Google Open Buildings 2.5D Temporal (2023). Bengaluru has 1,635,860. The map app draws each one by its kind: homes with balconies, stair heads and tanks, flats, shops with shutters and their names, glass and concrete offices, schools, hospitals, temples, mosques, churches and sheds. Buildings no longer follow the two inks of the page, and trees are green.
**Why.** The owner asked for better buildings that feel like the real ones. Along one drive only 104 of 6,635 mapped buildings had their floors recorded, so nearly all were drawn as the same box.
**Checked.** On 960 buildings in the south of Bengaluru with known floors, the measured height is within one floor for 83%; drawing two floors everywhere would be right for 63%. Reading the height map at 4 m instead of 2 m changes that by less than one point and is about four times faster.
**Considered.** Photographs on the walls (not chosen: no open set covers these streets). Roof colours from satellite pictures (not looked into).
**Cost if wrong.** Paint, windows, balconies and what stands on a roof are drawn, not recorded, except for the few colours OpenStreetMap has. The page says so. Buildings of three to six floors are measured about a fifth too low; lower and higher ones come out within a tenth (medians, against 3.1 m a floor). A place set on the wrong building puts its name on the wrong wall. A building over the road, such as a metro station, is left out because it would hide the trip.

## D79 · 2026-12-24 · [app] Draw the drive on the city's own roads, with lanes, and let the ground have its own colours
**Decision.** The driving view no longer uses the street lines of the base map. The street files now keep the number of lanes and whether a street is a bridge, and the route server hands out the streets of one map tile with their width, their junctions and the distance to the other side of the road. The page draws asphalt, footpaths, kerbs, the planted strip in the middle, lane lines, stop lines, crossings, lamps and signals from that. The driver takes a lane on the left half. Other traffic keeps left, keeps its lane and its distance, and stops at red; motorcycles, scooters, autos, buses, small and large trucks are among it. The ground, the green and the water have natural colours; the page around the map keeps its two inks.
**Why.** The owner asked for better vehicles and roads. With the base map's lines every road of a kind had the same width, and nothing knew where a junction was.
**Checked.** In Bengaluru lanes are recorded for 95% of trunk road pieces, 60% of primary, 41% of secondary, 24% of tertiary and 1% of residential ones. In Delhi it is 68%, 42%, 32%, 14% and 1%. The rest gets the usual number for its kind. A road is never drawn wider than the way to its other side allows. The drive runs at 55 to 60 pictures a second on the owner's laptop, after far vehicles got simpler bodies; before that it was 42.
**Considered.** Widths that vary by street in the base map's own line layers (tried first: near the camera it uses finer tiles and draws them up to twice too wide). A traffic simulation with measured flows (not possible: nobody publishes flows for these cities).
**Cost if wrong.** Traffic, signals, crossings, lamps and paint are drawn, not recorded, and the page says so. A flyover lies flat on the road below it. A trip that runs under one is drawn on top of it. The colours of autos and buses in each city come from general knowledge.

## D80 · 2026-12-24 · [process] Ask a second public OpenStreetMap server when the first one fails
**Decision.** `india/streets.py` takes turns between overpass-api.de and overpass.private.coffee.
**Why.** The first one answered 502 for hours, and three cities were waiting for their streets. With the second one they arrived within half an hour.
**Cost if wrong.** The two servers may be some minutes apart, so a street changed in between can be missing at the edge of a download tile.

## D81 · 2026-12-24 · [app] Put the map app on the internet, with a server that tells less than the one at home
**Decision.** `scripts/online.py` makes one Vercel project out of the website and the route server and publishes it. This replaces the "one computer only" part of D77. GitHub Pages keeps the site without the map, because it cannot run a server. The street files and the bus speeds travel inside the server function, packed. The buildings lie in a public file store, one file for each city, and are read in parts. Strangers get whole minutes for a whole trip, a trip drawn at one steady speed, no map of the slow roads, and at most 30 ways a minute and 500 a day from one address. A road is only kept clear for a crew with a code.
**Why.** The owner asked for it. The bus speeds stay private (D32), and exact times along a trip, or many small questions, could rebuild them. Without the code anyone could clear a road for themselves.
**Checked.** Tests read every field of an answer. The script stops when a street, place or speed file is in the public folder.
**Considered.** Publishing without the bus speeds (not chosen: every time would be a guess from the kind of road). The buildings inside the deployment (not possible: the free plan takes 100 MB in one go, and they are 173 MB packed).
**Cost if wrong.** The speeds are those of the day it was published. After 90 minutes the page uses the typical speed of the hour and says so, until it is published again. Trips under way, and the count of questions, live in the memory of one copy of the server: when Vercel runs two, they do not know of each other. Whole minutes still tell a patient visitor the average speed of a long trip.

## D82 · 2026-12-24 · [app] Build landmarks from their mapped parts, large buildings in the levels that were measured, and everything at its true size
**Decision.** `india/buildings.py` now also reads the building parts of Overture Maps, which volunteers drew in OpenStreetMap: 1,186 buildings in the five cities have them, among them Vidhana Soudha, Charminar, Humayun's Tomb and the Lotus Temple. Each part has its own outline, foot, top, colour and roof, and the page draws domes, onion domes, cones, hipped, gabled and eight other roofs. A large building without parts is cut into the levels that the height map shows, such as a tower on a low base (`india/massing.py`). Tombs, gates and towers of the past get arches and bare stone instead of windows, and the space below an arch stays open. Nothing is stretched any more: from close by, buildings and vehicles have their true size. On a phone vehicles are 1.2 times as large.
**Why.** The owner asked for models as close to the real ones as possible. In central Bengaluru 812 of 1,392 large buildings are not of one height, and 266 differ by more than 12 m, yet each was one block.
**Checked.** Against buildings whose parts were drawn by hand, the median error of the highest point fell from 12.5 m to 8.7 m in Bengaluru and from 9.7 m to 7.0 m in Delhi. It got better for 19 buildings and worse for 11. The 83% of D78 holds only for its 960 mostly low houses: in five other parts of Bengaluru 48% to 70% of the heights are within one floor.
**Considered.** Google's Photorealistic 3D Tiles, which are scans of real cities (not possible: Google does not offer them for India). One correction of the heights for all cities (tried: it made them worse in two of three cities when tested on a city it had not seen).
**Cost if wrong.** Windows, balconies, shop fronts and most wall colours are still drawn. A landmark is only as good as what volunteers drew: the Qutb Minar has no parts, so it is a fluted shaft of the right height that does not get thinner towards the top. Whether something is a monument is guessed from its name and the places in it. A level can be cut where trees or a crane stood in the satellite picture.

## D83 · 2026-12-24 · [app] Draw what is there at once, ask ahead for the rest, and start a trip in one question
**Decision.** The map no longer waits for the last tile of its background before it draws anything. The high buildings of a wide view come in small files of their own, one for each large map tile, instead of one file for the whole city. As soon as a way is on the page, the streets and houses at its start are asked for, before anyone presses start. Houses near the driver are built first, then those further away, then the distance and the trees. The building files keep only the steps between corners. A server that does not know an offer works the way out again and starts it in the same question. The five cities are buttons in the panel, no longer a list hidden behind the name on the sign.
**Why.** The owner did not find how to change the city, and found the models slow. Looking for the reason showed two faults: one late background tile kept the page blank, and online 11 of 20 starts did nothing, because the copy of the server that was asked was not the one that had made the offer.
**Checked.** Old and new page, built the same way, in turns, over 90 ms and 12 Mbit/s, the same trip in Bengaluru, lowest to highest of each: first map 2.9 to 4.7 s, now 1.4 to 1.8 s; high buildings after the answer 2.3 to 4.7 s, now 0.2 to 0.6 s; first houses after start 1.8 to 3.1 s, now 0.4 to 0.8 s; 3.9 MB of buildings, now 1.5 MB. Until everything stands it takes 3 to 9 s in both, depending on what else the laptop does. Driving at 8 times the speed runs at 55 to 56 pictures a second, before 58 to 59. With the background tiles held back for 14 s the trip and the houses are drawn all the same.
**Considered.** Building the whole drive before start is pressed (not chosen: it would cost phones battery for trips nobody starts).
**Cost if wrong.** Asking ahead loads about half a megabyte for a trip that is perhaps never started. Trips under way are still known to one copy of the server only (D81), so a road that a crew clears may not be known to everyone online.

## D84 · 2026-12-24 · [app] Show the drive by night, in rain, from three cameras, and with a voice
**Decision.** Night follows the real position of the sun over the city, two degrees below the horizon, and a switch overrules it. At night the page takes darker inks, windows and shops are lit, monuments are lit from below, and lamps and vehicles throw light on the road. Rain is a switch on the drive. The drive can be seen from behind, from the driver's seat or from above, the next turn can be spoken by the voice of the device, and an ambulance or a fire engine has a siren. Sound and rain are off until somebody switches them on.
**Why.** The owner asked for more features, and for bold ones. A drawn city that is always at noon does not look like the street outside.
**Checked.** Tests: at noon in June and December the sun over Delhi stands within half a degree of 90 degrees less the latitude and the tilt of the earth, and on 24 December it crosses the horizon at 7:11 and 17:31. With night and rain on, the drive runs at 59 pictures a second on the owner's laptop, and at 54 at 8 times the speed.
**Considered.** The real weather from an outside service (not chosen: it would tell another company where people look, and rain is not in the forecast, so the minutes would not follow it). The page says that rain is drawn and does not change the minutes.
**Cost if wrong.** Which window is lit is chance, not knowledge. People may think that the minutes know about the rain. The voice differs from device to device, and some have none.

## D85 · 2026-12-24 · [app] Let the ways race each other, share out a hundred drivers, find landmarks, and send a trip as a link
**Decision.** On the plan, an ambulance can be sent along every way at once, one minute in a second. For everyone else a hundred drivers who leave in the same five minutes are shared out by the rule of D77, and nobody is sent onto a road that is being kept clear. `india/sights.py` adds 43 to 94 landmarks for each city to the search, from the places and the buildings of Overture Maps. A trip can be copied as a link, which holds the city, who drives and the two ends.
**Why.** That trips are spread over several ways is the main idea of the project, and until now it was only a sentence on the page. The search did not know the India Gate or the Gateway of India.
**Checked.** Tests: the hundred add up, a kept road gets none, the code of a crew never gets into a link, and online the shares are worked out from the whole minutes that are on the page anyway.
**Considered.** Taking every place that is marked as a monument or a historic site (tried: many were blocks of flats, gates of housing societies and shops, so each kind also has to have a fitting name).
**Cost if wrong.** How many trips a road takes in five minutes is assumed, not measured, so the shares are a simulation, and the page says so. Some landmarks are missing, and some are spelled in two ways. A link shows where somebody wants to go to whoever gets it.

## D86 · 2026-12-25 · [model] Let a small learned controller run the choke points, inside a box that has the last word
**Decision.** `green/` replaces the hand-made controller of `choke/`. A network of 186 numbers decides every two seconds whether the green ends. A box around it keeps the order of the turns, the minimum green, the turn for people on foot and a red limit of 230 s. When something breaks, the daily pattern, a stored plan or a simple rule takes over. Each junction may get its own order and weights, and about 1 in 10 of the asked drivers leaves later.
**Why.** The goal is jam time at choke points, not speed. In a harder simulated world the hand-made controller lost to a plain actuated signal.
**Checked.** 75 new junctions, scored once after everything was locked: police plans 23.4% jam time, actuated 9.2%, learned 5.9%, everything 4.0%, floor 0.4%. Seven of eight promises held. Ambulance priority cost more jam than promised. In SUMO, on 25 of the junctions, learned beat the police plans (29.5% to 9.0%) and tied with actuated (9.4%). All simulated.
**Considered.** Planning ahead by trying out futures, skipping empty turns, more inputs, max pressure (all tried, none better). A longer red limit cuts more jam, and is left to the city.
**Cost if wrong.** The exam ran in the simulator the controller learned in, and its lead over an actuated signal did not show up in SUMO. A plain actuated signal may do as well. Each junction is simulated alone, so the queue may only move to the next signal. A stuck camera is hard to notice, and there the fallback makes it worse.

## D87 · 2026-12-25 · [docs] Write the documentation around the choke points, from one results file
**Decision.** Twelve long pages about routing and forecasting are replaced by eight short ones about the controller. `python -m green.site` writes them from `green/results.json`. The old addresses forward to the new pages. One page keeps what is still used of the earlier work.
**Why.** The owner asked for documentation about what the project does now. Numbers that are typed by hand go wrong.
**Cost if wrong.** The text of the old pages is only in the git history.

## D88 · 2026-12-25 · [design] Tell people when to leave, not only which way to go
**Decision.** The map app shows the same trip at every quarter of an hour for the next four hours, or from a time the traveller chooses, and the latest time to leave for an arrival. A calendar reminder goes with it. Good times are shared out, so that the suggestion does not become the next rush.
**Why.** The owner asked for something people can use instead of comparisons. In the signal study 10% fewer cars at the peak did more than any controller.
**Checked.** `experiments/leave_time.py` replays 22,526 trips on days the pattern had not seen: when it promised 5 minutes or more, 83% did save time, and about 0.7 of the promise came. So only 0.7 is shown. The room for arrivals held for 80 to 92% of trips on the last two days, by city.
**Considered.** Deciding for the traveller that a long wait is not worth it: then hardly any trip got a suggestion (7 of 750), so the page says "if you can wait".
**Cost if wrong.** The speeds are of buses, from eight days, with few mornings and no difference between weekdays and Sundays. Online the page tells whole minutes at half-hour steps, and one question counts as four, because this says more about the speeds than one route does.

## D89 · 2026-12-25 · [docs] Lead the website and the documentation with spreading traffic, shown on maps
**Decision.** The landing page, the documentation and the README start from one goal: fewer jams by spreading trips over the city. Bengaluru before and after comes first, then four more cities, then leaving at another time, then the signals. `experiments/city_spread.ts` makes the numbers, `experiments/city_spread_maps.py` the maps.
**Why.** The owner asked for it. The pages had begun with signals and tables, and the goal was hard to see.
**Checked.** 20,000 trips in an hour: road over full falls from 224 to 91 km in Bengaluru, 241 to 80 in Delhi, 236 to 143 in Hyderabad, 273 to 262 in Chennai, and not at all in Mumbai (292 to 296, but the fullest road from 6.9 to 2.8 times its room). Against drivers who dodge jams alone it takes 1.5 to 2.4% off the driving time. Both comparisons and Mumbai are on the page.
**Cost if wrong.** The trips, the room on each road and the slowing curve are assumed, and every driver follows. The maps use no bus readings, and the pictures of the app were taken without the layer of slow roads, which is measured (D32).

## D90 · 2026-12-25 · [docs] Every formula beside the code that runs it
**Decision.** The documentation gets nine pages: six on the mathematics, a tour of the code, the addresses of the route server, and every constant with its kind (measured, assumed or chosen). The look of the site stays as it was.
**Why.** The owner asked for everything from code to mathematics. A redesign of the site was tried the same day and turned down by the owner in favour of the old look.
**How it stays true.** `green/maths.py` reads code excerpts and constants from the source files when the pages are made, and `tests/test_docs_site.py` fails when a page is older than its source. The sliders are checked against `allocation.js` in `src/lib/live.test.js`. Formulas are MathML: nothing to download.
**Cost if wrong.** A changed line of code means running `python -m green.site` again.

## D91 · 2026-12-25 · [docs] No labels, ink drawings, and maps that sit on the page
**Decision.** The coloured labels (simulated, measured, assumed) are gone from every page. Where a reader could take a number for a street measurement, a sentence says where it comes from. Drawings and graphs are black ink with one blue (`src/docs.css`). Maps are drawn straight onto the colour of the page and fade out at the edges. The rest keeps the old look, and the landing page keeps its old scenes; only the city spread is new, with Bengaluru in black and red on blue.
**Why.** The owner found the labels noisy and the maps pasted on. A first version also turned the documentation into a white article and the landing page into screens with large numbers. The owner turned both down and kept the drawings and the blue map.
**Cost if wrong.** A label cannot be missed, a sentence can. So the sentence stands at the top of each page with simulated numbers.

## D92 · 2026-12-25 · [docs] The forecasting model gets a section of its own
**Decision.** Seven pages after the idea: the way from a reading to a route, the data, ST-Mamba, its attention, its memory, its doubt, and all the models side by side. Every graph is drawn from `green/stmamba.json` and `green/models.json`, which hold what the trained weights did on real readings. "Run it", "Training", "Forecasting" and "Earlier work" are no longer pages; what was useful in them moved to the code, learning and price pages, and the old addresses forward.
**Why.** ST-Mamba was the plan this project started from, and the rewrite in D87 had cut it down to one page of formulas without a graph.
**What the traces showed.** 72% of the attention goes to detectors that no road link joins, and for an hour ahead those matter more than the neighbours. The step size of the memory reacts to a sudden fall only weakly on average. The 80% band holds 84% of all outcomes and 44% of new jams. One rebuilt rival, iTransformer, had its attention on the wrong axis, so its score is left out.
**Cost if wrong.** The pages explain one trained run (seed 1). Another run would show other channels and other favourite detectors, but not other scores.

