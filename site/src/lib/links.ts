import {resolve} from '$app/paths';

/** URL of a guide page, with the base path and the trailing slash the static output uses (docs/<slug>/index.html). */
export const docHref = (slug: string): string => resolve(`docs/${slug}/`);
export const homeHref = (): string => resolve('/');
