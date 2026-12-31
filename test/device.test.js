import assert from 'node:assert/strict';
import test from 'node:test';
import { busy, rowStep, split } from '../src/device.js';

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

test('up and down go one row in a panel with two columns', () => {
  const box = (row, column) => ({ left: 160 * column, top: 40 * row, bottom: 40 * row + 30 });
  const boxes = [box(0, 0), box(0, 1), box(1, 0), box(1, 1), box(2, 0)];
  assert.equal(rowStep(boxes, 1, 1), 3);
  assert.equal(rowStep(boxes, 3, -1), 1);
  assert.equal(rowStep(boxes, 3, 1), 4, 'the last row has one button');
  assert.equal(rowStep(boxes, 4, 1), 0, 'and then it starts again');
});
