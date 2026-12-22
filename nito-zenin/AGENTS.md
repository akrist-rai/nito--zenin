# AGENTS.md

Project-specific guidance for AI coding agents.

## Stack

Koa server (`server/`), SvelteKit pages built to static files with `adapter-static` (`src/routes/`, `src/lib/`), Bun as package manager, test runner and server runtime. The Vite build runs under Node (`scripts/build-site.ts`). The Python service in `web/` (`server.py`, `coordination.py`) stays Python; Koa proxies `/api` to it. Commands and the layout are in `README.md`.

## Guide content

The guide's pages are markdown in `content/*.md` with framework-neutral directives (`:::metrics`, `::chart`, `:::compare`, `:::steps`, `:::matrix`, plus the essay blocks). Read `VISUALS.md` before writing or changing a page: it lists every directive's syntax, the chart spec format and the pinned-numbers registry (`content/data/numbers.json`) that every charted or carded number must be listed in.

## Rules that tests enforce

- The content security policy is strict: no `unsafe-inline` for scripts. Inline-script counts are pinned per page in `server/csp.ts` (decision log 1, architecture document 2, planner 1, Route lab 1, every other page 0). Do not loosen the policy to make a page work; change the page.
- `frame-ancestors 'none'` everywhere except the one framed architecture document.
- Generated files (`src/lib/generated/`) are not committed; `bun run build:content` makes them.
- Pages must have `::tldr`, alt text on every figure, and pinned numbers; `bun run check` says what is missing.
- Set `BASE_PATH` (and the same value for `bun run build:content`) when building for a sub-path; `bun run build` does both.

Before saying a change is done: `bun test`, `bun run check`, `bun run check:types`, `bun run build`, and `bun scripts/overflow.ts` for anything visual.
