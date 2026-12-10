/* npx tsx --test lib/event/late.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latePushes } from './checks';

const END = Date.parse('2026-12-10T12:05:56Z');
const at = (s: number) => END + s * 1000;

test('a push within a minute of the close says nothing', () => {
  assert.deepEqual(latePushes([at(-30), at(40), at(60)], END), { grace: [], late: [] });
});

test('pushes 2 to 5 minutes after the close are the rush, noted only (Seoul and Peshawar on the day)', () => {
  const r = latePushes([at(126), at(134), at(274), at(300)], END);
  assert.deepEqual(r.grace, [at(126), at(134), at(274), at(300)]);
  assert.deepEqual(r.late, []);
});

test('a push past five minutes is late', () => {
  const r = latePushes([at(150), at(301), at(1800)], END);
  assert.deepEqual(r.grace, [at(150)]);
  assert.deepEqual(r.late, [at(301), at(1800)]);
});

test('no close yet: nothing is late', () => {
  assert.deepEqual(latePushes([at(9999)], NaN), { grace: [], late: [] });
});
