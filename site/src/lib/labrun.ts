import type {FetchLike} from './planner-api.ts';
import {browserReplay, type ReplayEvent, type ReplayResult} from './replay.ts';

export const REPLAY_TIMEOUT_MS = 30_000;
export const FALLBACK_NOTICE =
  'The replay service did not answer, so this is an approximate in-browser replay of the same model. It uses a different random stream, so its figures differ slightly from the service and from the numbers quoted in the guide.';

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

/**
 * Ask the Python service for the replay. When it is unreachable (502/503/504, a refused connection, or no answer
 * within 30 s), run the in-browser port instead and return a notice saying so. A refusal (4xx) is an error:
 * another model must not stand in for a request the service rejected. A run cancelled by the caller rejects
 * with an AbortError.
 */
export async function runLab(settings: LabSettings, {apiBase, fetchImpl = fetch, timeoutMs = REPLAY_TIMEOUT_MS, signal}: LabOptions): Promise<LabOutcome> {
  const query = new URLSearchParams({event: settings.event, seed: String(settings.seed), demand: String(settings.demand)});
  const timeout = AbortSignal.timeout(timeoutMs);
  const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const fallback = (): LabOutcome => ({result: browserReplay(settings.seed, settings.demand, settings.event), source: 'browser', notice: FALLBACK_NOTICE});
  let response: Response;
  try {
    response = await fetchImpl(`${apiBase}/api/coordination/replay?${query}`, {signal: both});
  } catch (e) {
    if (signal?.aborted) throw signal.reason instanceof Error && aborted(signal.reason) ? signal.reason : Object.assign(new Error('Replay cancelled'), {name: 'AbortError'});
    void e; // refused connection or timeout: the service is not there
    return fallback();
  }
  if (response.status >= 500) return fallback();
  if (!response.ok) {
    const detail = await response.json().then((b: {detail?: unknown; error?: unknown}) => b.detail ?? b.error).catch(() => undefined);
    throw new Error(typeof detail === 'string' ? detail : 'Replay unavailable. Check the local server and try again.');
  }
  try {
    return {result: (await response.json()) as ReplayResult, source: 'service', notice: null};
  } catch (e) {
    if (signal?.aborted) throw e;
    return fallback();
  }
}
