import { expect, test } from 'bun:test';
import { asker, help } from './ask.js';

const later = () => { let done; const p = new Promise((r) => (done = r)); return { p, done }; };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('an answer to an older question is dropped', async () => {
  const [a, b] = [later(), later()], waits = [a, b], ask = asker(() => waits.shift().p);
  const first = ask('route', { to: 'a' }), second = ask('route', { to: 'b' });
  b.done(reply({ minutes: 2 })); a.done(reply({ minutes: 1 }));
  expect(await first).toBeNull();
  expect(await second).toEqual({ minutes: 2 });
});
test('the sentence of the server is passed on', async () => {
  const ask = asker(async () => reply({ error: 'The start is missing.' }, 400));
  expect(await ask('route', {})).toEqual({ error: 'The start is missing.', status: 400 });
});
test('a server that is off is said in plain words', async () => {
  for (const answer of [async () => { throw new TypeError('failed'); }, async () => new Response('proxy error', { status: 500 }), async () => new Response('<html>', { status: 404 })])
    expect(await asker(answer)('route', {})).toEqual({ error: expect.stringContaining('routing is off'), off: true });
});
test('dropping the question drops its answer', async () => {
  const a = later(), ask = asker(() => a.p), first = ask('route', {});
  ask.drop(); a.done(reply({ minutes: 1 }));
  expect(await first).toBeNull();
});

test('a stranger is not sent to a terminal', () => { expect(help('localhost')).toContain('python'); expect(help('map.example')).toBe('try again in a minute.'); });
