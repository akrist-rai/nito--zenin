import {error} from '@sveltejs/kit';
import {HOME_SLUG, pageBySlug, readingOrder} from '#lib/pages.server.ts';
import type {PageServerLoad} from './$types';

export const load: PageServerLoad = () => {
  const page = pageBySlug(HOME_SLUG);
  if (!page) error(500, 'pages.json has no home page ("index")');
  const first = readingOrder()[0];
  return {page, next: first ? {slug: first.slug, title: first.title} : null};
};
