import { expect, test } from 'bun:test';
import { announce, say } from './voice.js';

const next = { turn: 'left', street: 'MG Road', at: 900, metres: 214 };

test('a turn is announced from far and from near, each once', () => {
  const said = new Set();
  expect(announce({ ...next, metres: 400 }, said)).toBeNull();
  expect(announce(next, said)).toBe('in 210 metres, turn left into MG Road');
  expect(announce({ ...next, metres: 150 }, said)).toBeNull();
  expect(announce({ ...next, metres: 40 }, said)).toBe('turn left');
  expect(announce({ ...next, metres: 20 }, said)).toBeNull();
});
test('a turn that comes at once is only said from near', () => {
  const said = new Set();
  expect(announce({ ...next, metres: 30 }, said)).toBe('turn left');
  expect(announce({ ...next, metres: 60 }, said)).toBeNull();
});
test('at high speed one sentence has to do', () => {
  const said = new Set();
  expect(announce({ ...next, metres: 180 }, said, 8)).toBe('turn left into MG Road');
  expect(announce({ ...next, metres: 30 }, said, 8)).toBeNull();
});
test('streets without a name, turning round, and the end', () => {
  expect(announce({ ...next, street: '', metres: 200 }, new Set())).toBe('in 200 metres, turn left');
  expect(announce({ turn: 'back', street: 'Ring Road', at: 1, metres: 200 }, new Set())).toBe('in 200 metres, turn round into Ring Road');
  expect(announce({ turn: 'straight', street: 'Ring Road', at: 1, metres: 200 }, new Set())).toBe('in 200 metres, go straight on on Ring Road'.replace('on on', 'on, on'));
  expect(announce(null, new Set())).toBeNull();
});
test('a device without a voice stays silent', () => { expect(say('turn left', undefined, undefined)).toBe(false); });
