import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Object3D, Quaternion, Vector3 } from 'three';
import { LabRobot } from '../src/lab-robot.js';
import { Pilot, think } from '../src/wire-ai.js';
import { WIRE, WireTask, bendWire } from '../src/wire-task.js';
import { exam, learn, randomFrom, randomWire } from '../tools/train-wire.js';

const specs = JSON.parse(readFileSync(new URL('../src/lab-robots.json', import.meta.url), 'utf8'));
const JOINTS = [1, 2, 3, 4, 5, 6, 7].map((n) => `joint${n}`);

/** Follows the wire from its first to its last point. aside: moves the ring off the middle, metres. */
function follow(task, aside = () => new Vector3()) {
  const { points } = task.wire;
  const events = [];
  for (let i = 28; i < points.length - 13; i += 2) {
    const way = points[Math.min(points.length - 1, i + 3)].clone().sub(points[i - 3]).normalize();
    const centre = points[i].clone().add(aside(i, way));
    const m = task.settle(centre, way);
    if (!m) { events.push('stuck'); continue; }
    const event = task.update(0.02, m);
    if (event) events.push(event);
  }
  return events;
}

test('the wire has the published length', () => {
  const { length, points } = new WireTask().wire;
  assert.ok(Math.abs(length - 0.21) < 0.006, `${length}`); // rounded corners cut a little off
  for (let i = 1; i < points.length; i++) assert.ok(points[i].distanceTo(points[i - 1]) < 0.00051);
});

test('a ring kept in the middle never touches, and finishes', () => {
  const task = new WireTask();
  assert.deepEqual(follow(task), ['start', 'done']);
  const r = task.result();
  assert.equal(r.touches, 0);
  assert.ok(r.offMean < 0.5 && r.time > 3);
});

test('a ring off the middle is measured, and one long scrape counts once', () => {
  const off = new WireTask();
  follow(off, (i, way) => new Vector3(0, 1, 0).cross(way).setLength(0.004));
  assert.equal(off.touches, 0);
  assert.ok(Math.abs(off.result().offMean - 4) < 0.5, `${off.result().offMean}`);
  const scrape = new WireTask();
  follow(scrape, (i) => new Vector3(0, i > 100 && i < 120 ? 0.0105 : 0, 0)); // on the first straight piece
  assert.equal(scrape.touches, 1);
  assert.ok(scrape.touchTime > 0.1);
});

test('the ring cannot pass through the wire or the posts', () => {
  const task = new WireTask();
  const way = new Vector3(0, 0, -1);
  const centre = task.wire.points[80].clone();
  task.at = task.wire.s(80);
  for (let i = 0; i < 60; i++) { // pushed 3 cm sideways
    const next = centre.clone().add(new Vector3(0.0005, 0, 0));
    if (!task.settle(next, way)) break;
    centre.copy(next);
  }
  const m = task.measure(centre, way);
  assert.ok(m.gap > -1e-5 && m.off < 0.0086, `${m.gap} ${m.off}`);
  task.at = task.wire.s(8);
  assert.equal(task.settle(task.wire.points[0].clone(), way), null);
});

test('Panda: reaches every place on the wire within its limits, and says no when it cannot', () => {
  const robot = new LabRobot('panda', specs.panda);
  const tool = new Object3D();
  tool.position.set(0, 0, 0.2);
  robot.links.hand.add(tool);
  const rest = JOINTS.map((j) => robot.get(j));
  const turn = tool.getWorldQuaternion(new Quaternion());
  for (const p of new WireTask().wire.points.filter((_, i) => i % 40 === 0)) {
    assert.ok(robot.reach(tool, p, turn, JOINTS, rest), `${p.toArray()}`);
    assert.ok(tool.getWorldPosition(new Vector3()).distanceTo(p) < 2e-5);
    assert.ok(tool.getWorldQuaternion(new Quaternion()).angleTo(turn) < 2e-4);
    for (const j of JOINTS) assert.ok(robot.get(j) > robot.joints[j].lower && robot.get(j) < robot.joints[j].upper);
  }
  const before = JOINTS.map((j) => robot.get(j));
  assert.equal(robot.reach(tool, new Vector3(1.5, 0.3, 0), turn, JOINTS, rest), false);
  assert.deepEqual(JOINTS.map((j) => robot.get(j)), before);
  assert.ok(WIRE.start.x < 0.855); // the maker's reach
});

const { stages } = JSON.parse(readFileSync(new URL('../src/wire-brains.json', import.meta.url), 'utf8'));

test('the trained AI traces the level and unseen wires without a touch', () => {
  const from = randomFrom(31);
  const r = exam(() => new Pilot(stages.at(-1).net), [bendWire(), ...Array.from({ length: 10 }, () => randomWire(from))]);
  assert.equal(r.clean, 1, JSON.stringify(r));
});

test('with little practice the AI does not arrive', () => {
  assert.equal(exam(() => new Pilot(stages[0].net), [bendWire()]).finished, 0);
});

test('the network learns in the right direction', () => {
  const random = randomFrom(5);
  const net = [[4, 3], [2, 4]].map(([n, from]) => ({ w: Float64Array.from({ length: n * from }, () => random() - 0.5), b: new Float64Array(n) }));
  const [x, push] = [[0.3, -0.7, 0.5], [0.8, -1.2]];
  const loss = () => think(net, x).reduce((s, v, i) => s + v * push[i], 0);
  const grad = net.map(({ w, b }) => ({ w: new Float64Array(w.length), b: new Float64Array(b.length) }));
  learn(net, x, () => push, grad);
  net.forEach((layer, l) => { for (const k of ['w', 'b']) layer[k].forEach((v, i) => {
    layer[k][i] = v + 1e-5; const up = loss();
    layer[k][i] = v - 1e-5; const down = loss();
    layer[k][i] = v;
    assert.ok(Math.abs((up - down) / 2e-5 - grad[l][k][i]) < 1e-6);
  }); });
});
