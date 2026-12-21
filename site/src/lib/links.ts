import {resolve} from '$app/paths';

/** URL of a guide page, with the base path and the trailing slash the static output uses (docs/<slug>/index.html). */
export const docHref = (slug: string): string => resolve(`docs/${slug}/`);
export const homeHref = (): string => resolve('/(guide)');

/** The trip planner and the Route lab: two pages with client code, built beside the guide. */
export const plannerHref = (): string => resolve('planner/');
export const labHref = (): string => resolve('lab/');
/** Prefix for the same-origin /api/* calls: the deployment base path ('' locally). */
export const apiBase = (): string => resolve('/(guide)').replace(/\/$/, '');
export const GITHUB_URL = 'https://github.com/akrist-rai/nito--zenin';
