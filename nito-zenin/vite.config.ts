import adapter from '@sveltejs/adapter-static';
import {sveltekit} from '@sveltejs/kit/vite';
import {defineConfig} from 'vite';
import {resolve} from 'node:path';

// SvelteKit 3 reads its configuration from here (there is no svelte.config.js any more).
// BASE_PATH is '' locally and '/nito--zenin' for GitHub Pages; the same value is read by the content pipeline
// (src/lib/content.ts), which bakes it into the links inside the rendered pages, so the two must be set together.
// The NITO_* variables let a test build into scratch directories without touching build/ or src/lib/generated/.
const base = process.env.BASE_PATH ?? '';
if (base && !/^\/[^/]/.test(base) || base.endsWith('/')) throw new Error(`BASE_PATH must be empty or start with "/" and not end with one, got "${base}"`);

export default defineConfig({
  // Tests point #generated at a scratch directory so a build never touches src/lib/generated/.
  // `bun run dev`: Koa (default port 8787) answers /api and proxies it to the Python service.
  server: {proxy: {'/api': `http://127.0.0.1:${process.env.PORT ?? 8787}`}},
  resolve: process.env.NITO_GENERATED_DIR ? {alias: {'#generated': resolve(process.env.NITO_GENERATED_DIR)}} : {},
  plugins: [
    sveltekit({
      adapter: adapter({pages: process.env.NITO_BUILD_DIR ?? 'build', assets: process.env.NITO_BUILD_DIR ?? 'build', strict: true}),
      outDir: process.env.NITO_KIT_DIR ?? '.svelte-kit',
      // Absolute, base-prefixed URLs: the Koa server also answers /docs/x without the trailing slash.
      paths: {base: base as '' | `/${string}`, relative: false},
      prerender: {handleHttpError: 'fail', handleMissingId: 'fail', handleUnseenRoutes: 'fail'},
    }),
  ],
});
