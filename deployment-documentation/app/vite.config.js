import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';
import { defineConfig } from 'vite';

// BASE_PATH is the folder the site is served from, such as /nito--zenin on GitHub Pages.
// SINGLE=1 builds one self-contained index.html that uses #/ addresses and opens without a server.
const single = !!process.env.SINGLE;
// The map app needs the route server on this machine and shows private speeds: it is left out of every build that is published.
const map = !single && !process.env.BASE_PATH;
const api = { '/api': 'http://127.0.0.1:3030' };

export default defineConfig({
  define: { __MAP__: map },
  server: { proxy: api }, preview: { proxy: api },
  plugins: [
    sveltekit({
      adapter: adapter(single ? { pages: 'single', assets: 'single', fallback: 'index.html' } : { fallback: '404.html' }),
      paths: { base: single ? '' : (process.env.BASE_PATH ?? '') },
      ...(single ? { router: { type: 'hash' }, output: { bundleStrategy: 'inline' } } : {})
    })
  ],
  build: single ? { assetsInlineLimit: 10_000_000 } : {}
});
