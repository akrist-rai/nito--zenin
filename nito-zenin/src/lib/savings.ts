// Savings of one policy against a baseline, as a percentage of the baseline's vehicle-minutes.
// Positive means the policy used less travel time. Returns null when the baseline has no travel time.
export type Minutes = Record<string, {minutes: number} | undefined>;

export function saving(policies: Minutes | undefined | null, baseline: string, policy = 'coordinated'): number | null {
  const base = policies?.[baseline]?.minutes;
  const other = policies?.[policy]?.minutes;
  if (!Number.isFinite(base) || !Number.isFinite(other) || (base as number) <= 0) return null;
  return (100 * ((base as number) - (other as number))) / (base as number);
}

// Plain words for a saving. Anything under 0.05 percentage points reads as no difference.
export function describe(percent: number | null): string {
  if (percent === null) return 'No travel time to compare';
  if (Math.abs(percent) < 0.05) return 'Similar total time';
  return `${Math.abs(percent).toFixed(1)}% ${percent > 0 ? 'less' : 'more'} travel time`;
}

export const BASELINES = {
  fastest: {label: 'Everyone takes the fastest route', note: 'Herd baseline: each group goes down one route together, by construction.'},
  logit: {label: 'Riders choose by softmax on travel time', note: 'Independent riders; temperature 30 s is assumed, not calibrated.'},
};
