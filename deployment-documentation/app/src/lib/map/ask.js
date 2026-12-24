// Questions to the route server on this machine.
const OFF = { error: 'routing is off. the map still works. start it with: python scripts/map_app.py', off: true };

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
    const r = await send(`/api/${name}`, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await r.json();
    return r.ok ? answer : { error: answer.error, status: r.status };
  } catch { return OFF; }
}
