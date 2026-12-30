import assert from 'node:assert/strict';
import test from 'node:test';
import { busy, split } from '../src/device.js';

test('a text names the key and the button', () => {
  assert.deepEqual(split('Take the hook ({2|D-pad right}), then ({F|R2}).'), ['Take the hook (', ['2', 'D-pad right'], '), then (', ['F', 'R2'], ').']);
  assert.deepEqual(split('Nothing here.'), ['Nothing here.']);
});

test('a controller that lies on the desk with worn sticks is not in use', () => {
  const pad = { axes: [0.1, -0.2, 0, 0], buttons: [{ pressed: false }] };
  assert.ok(!busy(pad));
  assert.ok(busy({ ...pad, axes: [0, -0.8, 0, 0] }));
  assert.ok(busy({ ...pad, buttons: [{ pressed: true }] }));
});
