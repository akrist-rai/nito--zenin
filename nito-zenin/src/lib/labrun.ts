import type {FetchLike} from './planner-api.ts';
import {browserReplay, type ReplayEvent, type ReplayResult} from './replay.ts';

export const REPLAY_TIMEOUT_MS = 30_000;
export const FALLBACK_NOTICE =
  'The replay service did not answer, so this is an approximate in-browser replay of the same model. It uses a different random stream, so its figures differ slightly from the service and from the numbers quoted in the guide.';

/** Shown inside the headline and beside the results table whenever the figures came from the in-browser replay. */
export const APPROX_MARKER = 'Approximate, in-browser replay: not the service run. These figures differ from the guide and from the Python replay.';

/** The query that restores a replay (seed, demand, scenario, window). Never written for an in-browser result, which a link could not reproduce. */
export function shareQuery(result: ReplayResult, step: number): string | null {
  if (result.approximate) return null;
  return `?${new URLSearchParams({event: result.event, seed: String(result.seed), demand: String(result.demand), step: String(step)})}`;
}

export type LabSettings = {event: ReplayEvent; demand: number; seed: number};
export type LabOutcome = {result: ReplayResult; source: 'service' | 'browser'; notice: string | null};
export type LabOptions = {
  /** Prefix for API paths ('' locally, the deployment base path otherwise). */
  apiBase: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  /** Cancels the run (a new run started, or the page left). A cancelled run is not replaced by the fallback. */
  signal?: AbortSignal;
};

const aborted = (e: unknown) => (e as {name?: string})?.name === 'AbortError';
const cancelled = (signal: AbortSignal): Error => (signal.reason instanceof Error && aborted(signal.reason) ? signal.reason : Object.assign(new Error('Replay cancelled'), {name: 'AbortError'}));

/**
 * Ask the Python service for the replay. When it is absent (a 5xx, a 404 or 405, any reply that is not JSON such as
 * the HTML 404 page GitHub Pages serves, a refused connection, or no answer within 30 s), run the in-browser port
 * instead and return a notice saying so. A refusal with a JSON body (other 4xx) is an error:
 * another model must not stand in for a request the service rejected. A run cancelled by the caller rejects
 * with an AbortError. One AbortController is chained to the caller's signal and a timer, instead of
 * AbortSignal.any / AbortSignal.timeout, which older Safari and Firefox lack.
 */
export async function runLab(settings: LabSettings, {apiBase, fetchImpl = fetch, timeoutMs = REPLAY_TIMEOUT_MS, signal}: LabOptions): Promise<LabOutcome> {
  const query = new URLSearchParams({event: settings.event, seed: String(settings.seed), demand: String(settings.demand)});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('The replay service did not answer in time', 'TimeoutError')), timeoutMs);
  const onCaller = () => controller.abort(signal!.reason);
  if (signal) { if (signal.aborted) onCaller(); else signal.addEventListener('abort', onCaller, {once: true}); }
  const fallback = (): LabOutcome => ({result: browserReplay(settings.seed, settings.demand, settings.event), source: 'browser', notice: FALLBACK_NOTICE});
  try {
    let response: Response;
    try {
      response = await fetchImpl(`${apiBase}/api/coordination/replay?${query}`, {signal: controller.signal});
    } catch {
      if (signal?.aborted) throw cancelled(signal);
      return fallback(); // refused connection or timeout: the service is not there
    }
    // "Service absent": a server error, or a host with no such route. GitHub Pages answers the API path with a 404 HTML page, so 404, 405 and any non-JSON reply count too.
    if (response.status >= 500 || response.status === 404 || response.status === 405) return fallback();
    if (!/\bjson\b/i.test(response.headers.get('content-type') ?? '')) return fallback();
    if (!response.ok) {
      const detail = await response.json().then((b: {detail?: unknown; error?: unknown}) => b.detail ?? b.error).catch(() => undefined);
      throw new Error(typeof detail === 'string' ? detail : 'Replay unavailable. Check the local server and try again.');
    }
    try {
      return {result: (await response.json()) as ReplayResult, source: 'service', notice: null};
    } catch (e) {
      if (signal?.aborted) throw cancelled(signal);
      void e;
      return fallback();
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCaller);
  }
}
