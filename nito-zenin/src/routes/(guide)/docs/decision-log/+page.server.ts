import {error} from '@sveltejs/kit';
import {THEME_LABELS, type Theme} from '#lib/generated.ts';
import {splitDecisionLog} from '#lib/decisionlog.ts';
import {hasDecisionTable, readingOrder} from '#lib/pages.server.ts';
import type {PageServerLoad} from './$types';

export const load: PageServerLoad = () => {
  const all = readingOrder();
  const i = all.findIndex(hasDecisionTable);
  if (i < 0) error(500, 'no page in pages.json carries the decision table');
  const page = all[i];
  const {before, after, rows, process, processSummary} = splitDecisionLog(page.html);
  const counts = new Map<string, number>();
  for (const r of [...rows, ...process]) for (const t of r.themes) counts.set(t, (counts.get(t) ?? 0) + 1);
  const chips = (Object.keys(THEME_LABELS) as Theme[]).filter((t) => counts.get(t)).map((t) => ({id: t, label: THEME_LABELS[t], count: counts.get(t) as number}));
  const ref = (p?: {slug: string; title: string}) => (p ? {slug: p.slug, title: p.title} : null);
  const {html: _html, ...meta} = page;
  return {page: meta, before, after, rows, process, processSummary, chips, prev: ref(all[i - 1]), next: ref(all[i + 1])};
};
