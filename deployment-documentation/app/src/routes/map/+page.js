import { error } from '@sveltejs/kit';

// The map app needs the route server on this machine and shows private speeds, so public builds do not have it.
export const prerender = __MAP__;
export const ssr = false;
// One expression, so that the bundler drops the import where __MAP__ is false. scripts/check-public.mjs checks that it did.
export const load = async () => (__MAP__ ? { App: (await import('#lib/map/MapApp.svelte')).default } : error(404, 'Not found'));
