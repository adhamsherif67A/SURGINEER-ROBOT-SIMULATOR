import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../src/pace.js';
import { keyOf } from '../src/robot-input.js';

const memory = () => { const kept = {}; return { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }; };
const run = (pace, ms, frames) => { for (let i = 0; i < frames; i++) pace.frame(ms); };

test('a slow chip loses the fine graphics within a second, then pixels, but never below the limit', () => {
  const store = memory();
  const pace = new Pace(1.5, true, store);
  run(pace, 50, 14);
  assert.deepEqual([pace.fine, pace.ratio], [false, 1.5]);
  run(pace, 50, 400);
  assert.equal(pace.ratio, 0.7);
  const next = new Pace(1.5, true, store);
  assert.deepEqual([next.fine, next.ratio], [false, 0.7], 'the next page starts there');
});

test('a fast chip keeps everything, also after a single slow frame', () => {
  const pace = new Pace(1.5, true, memory());
  for (let i = 0; i < 900; i++) pace.frame(i % 60 ? 16.7 : 200);
  assert.deepEqual([pace.fine, pace.ratio], [true, 1.5]);
});

test('fine graphics that the learner switched on stay on', () => {
  const pace = new Pace(1.5, false, memory());
  pace.choose(true);
  run(pace, 50, 400);
  assert.deepEqual([pace.fine, pace.ratio], [true, 0.7]);
});

test('keys work with another alphabet, and follow the letters of a Latin keyboard', () => {
  assert.equal(keyOf({ key: 'ص', code: 'KeyW' }), 'w');
  assert.equal(keyOf({ key: '١', code: 'Digit1' }), '1');
  assert.equal(keyOf({ key: 'W', code: 'KeyZ' }), 'w'); // a French keyboard
  assert.equal(keyOf({ key: 'Escape', code: 'Escape' }), 'escape');
});
