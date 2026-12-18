# Nito Zenin

The current documentation site. The independent map and trip planner are in `../../web`. Set `NEXT_PUBLIC_APP_URL` at build time to link to a hosted planner. Local builds default to the planner on port 8787.

## Preview the compiled site

If the package contains the generated `out/` folder, use Node.js 22.13+ to preview it without installing dependencies.

```sh
npm start
```

Open http://127.0.0.1:3000/ in a browser. Serve the site over HTTP so its scripts and routes resolve. The contents of `out/` can be deployed to a static host with directory indexes enabled.

## Develop and rebuild

Use Node.js 22.13 or later and npm. Run these commands in the same directory as this README.

```sh
npm ci
npm run dev
```

For a release, run the following commands.

```sh
npm test
npm run build
npx astryx doctor --built out
npm start
```

Set `NEXT_PUBLIC_BASE_PATH` before building for a subdirectory. For example, `NEXT_PUBLIC_BASE_PATH=/traffic npm run build`. The Pages workflow builds this directory for the configured repository subpath.

## Site content

The existing Markdown renderer, navigation, theme, mobile menu, search and copy controls are used throughout. Edit the seven articles in `content/` and the allowlist in `src/lib/content.ts`. Older articles and study assets are archived under `reference/` outside the static export.
