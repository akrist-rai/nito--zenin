import type {Plan, Snapshot} from './planner-types.ts';

// The planner's four calls to the Python service (through the Koa proxy). Each takes an injectable fetch and the
// path prefix, so the error handling is testable without a browser.
export const CITIES_ERROR = 'City list unavailable. Check the local server and retry.';

/** A fetch the planner can call (a test double needs no `preconnect`). */
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type ApiOptions = {apiBase: string; fetchImpl?: FetchLike; signal?: AbortSignal};

const detailOf = (body: unknown): string | undefined => {
  const b = body as {detail?: unknown; error?: unknown} | null;
  const d = b?.detail ?? b?.error;
  return typeof d === 'string' ? d : undefined;
};
const bodyOf = (res: Response) => res.json().catch(() => null);

export type Cities = {ok: true; cities: string[]; firstRun: boolean} | {ok: false; message: string};

export async function getCities({apiBase, fetchImpl = fetch, signal}: ApiOptions): Promise<Cities> {
  try {
    const response = await fetchImpl(`${apiBase}/api/cities`, {signal});
    if (!response.ok) throw new Error();
    let cities = (await response.json()) as string[];
    const firstRun = !cities.length;
    if (firstRun) {
      const all = await fetchImpl(`${apiBase}/api/cities?include_empty=true`, {signal});
      if (!all.ok) throw new Error();
      cities = (await all.json()) as string[];
    }
    return {ok: true, cities, firstRun};
  } catch (e) {
    if ((e as {name?: string}).name === 'AbortError') throw e;
    return {ok: false, message: CITIES_ERROR};
  }
}

export async function getNetwork(city: string, {apiBase, fetchImpl = fetch, signal}: ApiOptions): Promise<{kind: 'missing'} | {kind: 'ok'; data: Snapshot}> {
  const res = await fetchImpl(`${apiBase}/api/${city}/network`, {signal});
  if (res.status === 404) return {kind: 'missing'};
  const next = await bodyOf(res);
  if (!res.ok) throw new Error(detailOf(next) || 'City collection unavailable.');
  return {kind: 'ok', data: next as Snapshot};
}

export type PlanRequest = {origin: string; destination: string; period: 'observed' | 'forecast' | 'typical'; hour: number; stamp: number; price: number; stops: number; idle: number};

export async function getPlan(city: string, body: PlanRequest, {apiBase, fetchImpl = fetch, signal}: ApiOptions): Promise<Plan> {
  const response = await fetchImpl(`${apiBase}/api/${city}/plan`, {signal, method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const result = await bodyOf(response);
  if (!response.ok) throw new Error(detailOf(result) ?? 'Check the stop selection and fuel settings.');
  return result as Plan;
}

/** A manual refresh. The X-Nito-Refresh header is how the service tells a click on this page from a stray request. Read-only copies answer 403 with their reason. */
export async function collectCity(city: string, {apiBase, fetchImpl = fetch, signal}: ApiOptions): Promise<{status: string; source_updated: number}> {
  const res = await fetchImpl(`${apiBase}/api/${city}/collect`, {signal, method: 'POST', headers: {'X-Nito-Refresh': '1'}});
  const result = await bodyOf(res);
  if (!res.ok) throw new Error(detailOf(result) ?? 'Collection failed.');
  return result as {status: string; source_updated: number};
}
