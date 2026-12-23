import { error } from '@sveltejs/kit';
import pages from '#lib/pages.json';

export const entries = () => pages.filter((p) => p.slug !== 'docs').map((p) => ({ slug: p.slug }));

export function load({ params }) {
  if (params.slug === 'docs' || !pages.some((p) => p.slug === params.slug)) error(404, 'No documentation page with that name');
  return { slug: params.slug };
}
