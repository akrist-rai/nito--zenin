import { expect, test } from 'bun:test';
import { TOGETHER, field, over, reached, told } from './race.js';

const ways = [{ minutes: 10, cars: 60 }, { minutes: 12, cars: 40 }, { minutes: 30, cars: 0 }];

test('one vehicle on every way, or a hundred shared out', () => {
  expect(field(ways, false)).toEqual([{ way: 0, start: 0 }, { way: 1, start: 0 }, { way: 2, start: 0 }]);
  const all = field(ways, true);
  expect(all.length).toBe(100);
  expect(all.filter((v) => v.way === 1).length).toBe(40);
  expect(Math.max(...all.map((v) => v.start))).toBeLessThan(TOGETHER);
});
test('it is over when the last one is there, and a way without a car is not waited for', () => {
  expect(over(ways, false)).toBe(1800);
  expect(over(ways, true)).toBe(720 + TOGETHER);
});
test('where a vehicle is', () => {
  const steady = { far: [0, 500, 1000], minutes: 10 };
  expect(reached(steady, 300)).toBe(500);
  expect(reached(steady, -1)).toBeNull();
  expect(reached(steady, 601)).toBeNull();
  expect(reached({ ...steady, clock: [0, 100, 600] }, 100)).toBe(500);
});
test('what is said', () => {
  expect(told({ minutes: 10, others: [] }, false, [60, 40])).toEqual(['60 of 100', 'drivers who leave together take this way, 40 the other. a simulation: how much traffic a road takes is assumed.']);
  expect(told({ minutes: 10, others: [] }, false, [40, 30, 20, 10])[1]).toStartWith('drivers who leave together take this way, 30, 20 and 10 the others.');
  expect(told({ minutes: 10, others: [{ minutes: 13 }, { minutes: 12 }] }, true)[1]).toStartWith('this one is 2 min ahead of the next.');
  expect(told({ minutes: 10, others: [{ minutes: 10 }] }, true)[1]).toStartWith('the next one takes as long.');
});
