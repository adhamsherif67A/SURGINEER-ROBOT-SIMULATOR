import test from 'node:test';
import assert from 'node:assert/strict';
import { testShape } from '../src/shape.js';
import { Tissue, bedHeight } from '../src/tissue.js';

function make() {
  const g = testShape();
  return new Tissue(g.attributes.position.array, Uint32Array.from(g.index.array));
}
const run = (t, seconds) => { for (let i = 0; i < seconds * 60; i++) t.step(1 / 60); };
const top = (t) => { let m = 0; for (let i = 0; i < t.count; i++) if (t.pos[3 * i + 1] > t.pos[3 * m + 1]) m = i; return t.pos.slice(3 * m, 3 * m + 3); };
const centre = (t) => { let y = 0; for (let i = 0; i < t.count; i++) y += t.pos[3 * i + 1]; return y / t.count; };
const volumeError = (t) => Math.abs(t.volume() / t.restVolume - 1);

test('rests without tearing and keeps its volume', () => {
  const t = make();
  assert.ok(t.linksLeft > 100, `links ${t.linksLeft}`);
  run(t, 3);
  assert.equal(t.torn, 0);
  assert.ok(volumeError(t) < 0.02, `volume error ${volumeError(t)}`);
  assert.ok(Math.max(...t.vel.map(Math.abs)) < 0.05, 'should settle');
});

test('a gentle pull stretches the strands but does not tear them', () => {
  const t = make();
  const [x, y, z] = top(t);
  assert.ok(t.grabAt(x, y, z));
  t.moveGrab(x, y + 0.005, z);
  run(t, 2);
  assert.equal(t.torn, 0);
});

test('a hard pull tears strands and stays stable', () => {
  const t = make();
  const [x, y, z] = top(t);
  t.grabAt(x, y, z);
  t.moveGrab(x, y + 0.08, z);
  run(t, 3);
  assert.ok(t.torn > 0);
  assert.ok(t.pos.every(Number.isFinite));
  assert.ok(volumeError(t) < 0.1, `volume error ${volumeError(t)}`);
});

test('once every strand is cut it lifts free, with nothing torn', () => {
  const t = make();
  for (let i = 0; i < t.linkAlive.length; i++) t.cutLink(i);
  assert.equal(t.linksLeft, 0);
  const before = centre(t);
  const [x, y, z] = top(t);
  t.grabAt(x, y, z);
  t.moveGrab(x, y + 0.06, z);
  run(t, 3);
  assert.equal(t.torn, 0);
  assert.ok(centre(t) - before > 0.03, `lifted ${centre(t) - before}`);
});

test('a freed shape keeps its length when held up, instead of folding', () => {
  const t = make();
  const length = () => { let lo = 1, hi = -1; for (let i = 0; i < t.count; i++) { lo = Math.min(lo, t.pos[3 * i]); hi = Math.max(hi, t.pos[3 * i]); } return hi - lo; };
  const before = length();
  const [x, y, z] = top(t);
  for (let i = 0; i < t.linkAlive.length; i++) t.cutLink(i);
  t.grabAt(x, y, z);
  t.moveGrab(x, y + 0.08, z);
  run(t, 2.5);
  assert.ok(length() / before > 0.8, `kept ${length() / before}`);
});

test('held tissue cannot be pushed through the liver', () => {
  const t = make();
  const [x, y, z] = top(t);
  t.grabAt(x, y, z);
  t.moveGrab(x, y - 0.08, z);
  run(t, 2);
  for (let i = 0; i < t.count; i++) assert.ok(t.pos[3 * i + 1] >= bedHeight(t.pos[3 * i], t.pos[3 * i + 2]) - 1e-6, `point ${i} is under the liver`);
  assert.ok(volumeError(t) < 0.1, `volume error ${volumeError(t)}`);
});
