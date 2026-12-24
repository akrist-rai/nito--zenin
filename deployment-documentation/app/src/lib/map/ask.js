// Questions to the route server, on this machine or behind the online copy of the page.
/** What to do when nobody answers. */
export const help = (host = globalThis.location?.hostname) => (!host || /^(localhost|127\.0\.0\.1)$/.test(host) ? 'start it with: python scripts/map_app.py' : 'try again in a minute.');

const PATIENCE = 25_000; // a lost connection says nothing, and without an end the page would wait for ever

/** Asks one thing at a time: when a newer question is out, the answer to the older one is null. */
export function asker(send = fetch) {
  let last = 0;
  const ask = async (name, body) => {
    const mine = ++last, answer = await question(name, body, send);
    return mine === last ? answer : null;
  };
  ask.drop = () => { last++; };
  return ask;
}

/** body: sent as JSON. Without one it is a plain read, and name may carry ?words. */
export async function question(name, body, send = fetch) {
  try {
    const r = await send(`/api/${name}`, { signal: AbortSignal.timeout(PATIENCE), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = await r.json();
    return r.ok ? answer : { error: answer.error, status: r.status };
  } catch { return { error: `routing is off. the map still works. ${help()}`, off: true }; }
}

/** Starts the way that is shown. A server that does not know it, or no longer, works it out again and starts that one at once.
    q: the question behind the answer. trip: the trip this one takes the place of. */
export async function begin(shown, q, trip, send = fetch) {
  const s = await question('start', { offer: shown.offer, ...(trip && { trip }) }, send);
  if (s.trip) return { trip: s.trip, answer: shown };
  if (s.status !== 404) return s;
  const a = await question('route', { ...q, ...(trip && { trip }), go: true }, send);
  return a.error ? a : { trip: a.trip, answer: a };
}
