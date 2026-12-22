import {PRIMARY_NAV, type NavGroup} from '#lib/site.ts';
import {groupsOf, pageBySlug, readingOrder} from '#lib/pages.server.ts';
import type {LayoutServerLoad} from './$types';

export const load: LayoutServerLoad = () => {
  for (const item of PRIMARY_NAV) if (!pageBySlug(item.slug)) throw new Error(`header link "${item.label}" points to /docs/${item.slug}/, which is not a page in pages.json`);
  const groups: NavGroup[] = groupsOf(readingOrder());
  return {groups};
};
