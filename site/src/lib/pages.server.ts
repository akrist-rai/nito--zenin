// Server-side (build-time) access to the pages that `bun run build:content` wrote. Never imported by client code:
// the files are large and every page is already rendered to HTML.
import type {Heading} from './markdown';
import pagesJson from '#generated/pages.json';
import movedJson from '#generated/moved.json';

export type GuidePage = {
  slug: string; title: string; date: string; description: string; group: string; order: number; html: string; tldr: string;
  dateLabel: string; kind: 'page' | 'essay'; written: string; status: string; meta: string;
  decisions: number[]; decisionIds: string[]; headings: Heading[]; tags: string[]; charts: string[];
};

export const allPages = pagesJson as unknown as GuidePage[];
/** Old addresses that now point at another page: each builds a short page that refreshes to its target. */
export const movedPages = movedJson as {slug: string; target: string; title: string}[];
export const movedBySlug = (slug: string) => movedPages.find((m) => m.slug === slug);
export const HOME_SLUG = 'index';

/** Reading order, home excluded (the old guide's getPages()). */
export const readingOrder = (): GuidePage[] => allPages.filter((p) => p.slug !== HOME_SLUG).sort((a, b) => a.order - b.order);
export const pageBySlug = (slug: string): GuidePage | undefined => allPages.find((p) => p.slug === slug);

export function groupsOf(pages: GuidePage[]): {name: string; pages: {slug: string; title: string}[]}[] {
  const out: {name: string; pages: {slug: string; title: string}[]}[] = [];
  for (const p of pages) {
    let g = out.find((x) => x.name === p.group);
    if (!g) out.push((g = {name: p.group, pages: []}));
    g.pages.push({slug: p.slug, title: p.title});
  }
  return out;
}

export const DECISION_LOG_MARKER = '<div class="declog">';
/** The one page whose body holds the interactive decision table; it has its own route. */
export const hasDecisionTable = (p: GuidePage): boolean => p.html.includes(DECISION_LOG_MARKER);
