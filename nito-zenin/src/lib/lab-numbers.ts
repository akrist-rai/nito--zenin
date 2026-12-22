// The replay figures quoted on the Route lab page. They are pinned by tests/test_site_numbers.py, which re-runs the
// replay (seeds 100 to 139, 36 trips per window) and fails when any of these change; site/src/lib/lab-numbers.test.ts
// reads that file and fails when this one drifts from it. All are simulated; the 30 s temperature is assumed.

export type Sweep = {theta: number; delay: number; wins: number; none: number; shift: number};

/** Saving of coordination over softmax riders by assumed temperature: delay scenario, seeds better (of 40), no event, clear-road shift. */
export const TEMPERATURE_SWEEP: Sweep[] = [
  {theta: 5, delay: 5.22, wins: 40, none: 3.44, shift: 2.49},
  {theta: 10, delay: 2.76, wins: 40, none: 1.79, shift: 1.32},
  {theta: 30, delay: 0.18, wins: 35, none: 0.84, shift: 1.38},
  {theta: 60, delay: -0.05, wins: 15, none: 0.87, shift: 1.84},
  {theta: 120, delay: 0.06, wins: 24, none: 1.04, shift: 2.34},
  {theta: 300, delay: 0.16, wins: 32, none: 1.13, shift: 2.49},
];
export const ASSUMED_THETA_S = 30;

export const HEADLINE = {
  seeds: 40,
  /** Delay scenario, 36 trips per window, against everyone taking the fastest route (a herd by construction). */
  vsFastest: {saving: 9.09, wins: 40},
  /** The same runs against riders who choose by softmax on travel time at the assumed 30 s temperature. */
  vsLogit: {saving: 0.18, wins: 35},
  noDelayVsLogit: 0.84,
  shiftVsLogit: 1.38,
  heavyVsLogit: {demand90: 6.96, demand120: 8.55},
};

export const signedPercent = (v: number): string => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`;
