import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeIO } from '@gltf-transform/core';
import { Vector3 } from 'three';
import { Exposure, FRONT, LANDMARKS, STEPS } from '../src/exposure.js';
import { HUNG, Organs, TEAR } from '../src/organs.js';

const calm = { pull: { x: 0, z: 0 }, angle: 15, tight: false, torn: false, seen: true };
const front = { ...calm, pull: { x: 0.012, z: -0.006 }, angle: 70 };
const back = { ...calm, pull: { x: -0.012, z: 0.006 } };

test('the listed steps finish the phase without a mistake', () => {
  const e = new Exposure();
  const hold = (view) => { let said; for (let i = 0; i < 10; i++) said ??= e.watch(0.1, view); return said; };
  const moves = [() => e.lift(), () => e.grip('neck'), () => hold(front), () => hold(back), () => Object.keys(LANDMARKS).forEach((id) => e.point(id)), () => e.pause()];
  STEPS.forEach(({ id }, i) => { assert.equal(e.next.id, id); moves[i](); });
  assert.equal(e.next, undefined);
  assert.deepEqual(e.mistakes, []);
});

test('a view counts only when it is held, seen, and by the neck', () => {
  const e = new Exposure();
  e.lift();
  e.grip('body');
  for (let i = 0; i < 20; i++) e.watch(0.1, front);
  assert.ok(!e.front);
  e.grip('neck');
  for (let i = 0; i < 20; i++) e.watch(0.1, { ...front, seen: false });
  for (let i = 0; i < 20; i++) e.watch(0.1, i % 3 ? front : calm);
  assert.ok(!e.front);
});

test('mistakes are counted, and only a torn duct is critical', () => {
  const e = new Exposure();
  assert.equal(e.grip('neck').kind, 'mistake');
  assert.equal(e.point('sulcus').kind, 'mistake');
  e.lift();
  assert.equal(e.point('duodenum').kind, 'mistake');
  assert.equal(e.pause().kind, 'note');
  assert.equal(e.watch(0.1, { ...front, torn: true }).kind, 'critical');
  assert.equal(e.watch(0.1, { ...front, torn: true }), null);
  assert.equal(e.mistakes.filter((m) => m.critical).length, 1);
});

const doc = await new NodeIO().read('public/anatomy.glb');
const mesh = doc.getRoot().listNodes().find((n) => n.getName() === 'gallbladder').getMesh().listPrimitives()[0];
function lifted() {
  const o = new Organs(mesh.getAttribute('POSITION').getArray(), Uint32Array.from(mesh.getIndices().getArray()), mesh.getAttribute('_BED').getArray());
  o.finishLift();
  return o;
}
function pull(o, way, seconds = 2) {
  const at = o.neck;
  const goal = at.clone().add(new Vector3(...way));
  assert.equal(o.grip(at), 'neck');
  const start = at.clone();
  for (let t = 0; t < seconds; t += 1 / 60) o.pullTo(at.lerpVectors(start, goal, Math.min(1, t / (seconds / 2))), 1 / 60);
}

test('the organs hold still after the lift, and a gentle pull opens the triangle on both sides', () => {
  const o = lifted();
  assert.ok(o.tissue.pos.every(Number.isFinite));
  assert.ok(o.strain < 1.1, `duct at rest ${o.strain}`);
  pull(o, [0.012, -0.003, -0.009]);
  assert.ok(o.angle > FRONT.angle && !o.torn && o.pull.x > 0.006);
  o.release();
  for (let i = 0; i < 90; i++) o.update(1 / 60);
  pull(o, [-0.022, 0.004, 0.01]);
  assert.ok(o.pull.x < -0.006 && o.pull.z > 0.002 && !o.torn);
});

test('the neck hangs where the rules say, and a pull that starts before the lift has settled still counts', () => {
  const o = new Organs(mesh.getAttribute('POSITION').getArray(), Uint32Array.from(mesh.getIndices().getArray()), mesh.getAttribute('_BED').getArray());
  o.startLift();
  for (let i = 0; i < 4.2 * 60; i++) o.update(1 / 60);
  assert.ok(!o.hung, 'the lift must still be settling here');
  pull(o, [0.012, -0.003, -0.009], 3);
  assert.ok(o.hung && o.angle > FRONT.angle && o.pull.x > FRONT.right, `pull ${o.pull.x}, angle ${o.angle}`);
  assert.ok(lifted().neck.distanceTo(HUNG) < 0.0005);
});

test('a hard pull tears the duct', () => {
  const o = lifted();
  pull(o, [0.035, -0.01, -0.03]);
  assert.ok(o.torn, `strain ${o.strain} of ${TEAR}`);
  for (let i = 0; i < 90; i++) o.update(1 / 60);
  assert.ok(o.strain < 0.7, `the loose end shrinks back, now ${o.strain}`);
});
