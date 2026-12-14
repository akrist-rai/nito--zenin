# Reshaping traffic docs

Documentation site for [reshaping-traffic](https://github.com/akrist-rai/reshaping-traffic). Next.js 16 (App Router), components from the Astryx design system (`@astryxdesign/core`, neutral theme).

```bash
npm install
npm run dev      # http://localhost:3000
npm run build
```

## Deploy on Vercel

Import the repo in Vercel. The Next.js preset needs no settings: build command `next build`, no environment variables.

## Edit content

- Pages are Markdown in `content/` with `title`, `description`, `group` and `order` in the frontmatter.
- In a page, `{{figure:pipeline|v2|roadmap}}` places a diagram from `src/components/Figures.tsx`, `{{component:papers|decisions}}` places a table, and a `:::warning` block renders a banner.
- Papers live in `src/lib/papers.ts`, design decisions in `src/lib/decisions.json`, result images in `public/results/`.
- Astryx is configured by `npx astryx init` (see `AGENTS.md`). Look up any component with `npx astryx component <Name>`.

Numbers on the Results pages come from a synthetic METR-LA-like world. Update them when real METR-LA runs exist.
