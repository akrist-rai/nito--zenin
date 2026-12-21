import {error} from '@sveltejs/kit';
import {hasDecisionTable, HOME_SLUG, pageBySlug, readingOrder} from '#lib/pages.server.ts';
import type {EntryGenerator, PageServerLoad} from './$types';

// One route for every page in pages.json except the home page and the page with the interactive decision table
// (docs/decision-log/ has its own route, which wins over this one).
export const entries: EntryGenerator = () => readingOrder().filter((p) => !hasDecisionTable(p)).map((p) => ({slug: p.slug}));

export const load: PageServerLoad = ({params}) => {
  const page = pageBySlug(params.slug);
  if (!page || page.slug === HOME_SLUG) error(404, 'No such page');
  const all = readingOrder();
  const i = all.findIndex((p) => p.slug === page.slug);
  const ref = (p?: {slug: string; title: string}) => (p ? {slug: p.slug, title: p.title} : null);
  return {page, prev: ref(all[i - 1]), next: ref(all[i + 1])};
};
