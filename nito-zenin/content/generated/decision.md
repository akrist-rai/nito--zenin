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
