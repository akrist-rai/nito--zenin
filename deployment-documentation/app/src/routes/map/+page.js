import { error } from '@sveltejs/kit';

// The map app needs the route server on this machine and shows private speeds, so public builds do not have it.
export const prerender = __MAP__;
export const ssr = false;
/** The map is the largest part of the page, so it is asked for together with the panel and not after it, and so is the way to the map tiles. */
function ahead() {
  import('#lib/map/stage.js').catch(() => {}); // the panel says so when the map cannot be loaded
  document.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href: 'https://tiles.openfreemap.org', crossOrigin: '' }));
}
// One expression, so that the bundler drops the imports where __MAP__ is false. scripts/check-public.mjs checks that it did.
export const load = async () => (__MAP__ ? (ahead(), { App: (await import('#lib/map/MapApp.svelte')).default }) : error(404, 'Not found'));
