import {label} from './signals.ts';
import type {Row} from './planner-types.ts';

export const riskDirection = (filter: string): 'slow' | 'fast' | null => (({slowRisk: 'slow', fastRisk: 'fast'}) as Record<string, 'slow' | 'fast'>)[filter] ?? null;

/** The traffic explorer's list: matching rows for a category and a text query, in the order the planner always used. */
export function filterRows(all: Row[], mode: string, query: string): Row[] {
  const risk = riskDirection(mode), q = query.toLowerCase();
  const kind = mode === 'signalReview' ? 'signal' : 'bump';
  const rows = all.filter((r) => (label(r) + ' ' + r.id).toLowerCase().includes(q)
    && ((risk && r.event_probability) || mode === 'all' || mode === r.pattern || (r as unknown as Record<string, unknown[] | undefined>)[mode]?.length
      || (mode === 'police' && r.hotspot) || (mode === 'signalReview' && r.review?.signal) || (mode === 'bumpReview' && r.review?.bump)));
  return rows.sort((a, b) => risk ? b.event_probability![risk] - a.event_probability![risk]
    : mode.endsWith('Review') ? (a.review![kind] ?? 0) - (b.review![kind] ?? 0)
    : (b.delay_s || 0) - (a.delay_s || 0));
}
