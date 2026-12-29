import test from 'node:test';
import assert from 'node:assert/strict';
import { walk } from '../src/walk.js';

const box = [0, 0, 1, 0.5, 0];

test('walking into a side stops at body distance, and a slant slides along it', () => {
  assert.deepEqual(walk(0, 2, 0, -5, 0.25, [box]).map((v) => +v.toFixed(6)), [0, 0.75]);
  const [x, z] = walk(0, 2, 0.8, -3, 0.25, [box]);
  assert.ok(x > 0.5 && Math.abs(z - 0.75) < 1e-6);
});

test('a turned box blocks along its turned side', () => {
  const [, z] = walk(0, 3, 0, -3, 0.25, [[0, 0, 1, 0.5, Math.PI / 2]]);
  assert.ok(Math.abs(z - 1.25) < 1e-6, `${z}`);
});

test('one huge step cannot jump through a thin wall', () => {
  const [, z] = walk(0, 2, 0, -50, 0.25, [[0, 0, 5, 0.05, 0]]);
  assert.ok(z > 0.29);
});
