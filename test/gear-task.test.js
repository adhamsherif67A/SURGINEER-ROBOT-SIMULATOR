import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { FINGER, GearTask, HOLDER, HUB, misfit, MODULE, PIN, PINS, rounds, TAB, TIP, TRAYS, WHEELS } from '../src/gear-task.js';
import { LabRobot } from '../src/lab-robot.js';

const specs = JSON.parse(readFileSync(new URL('../src/lab-robots.json', import.meta.url), 'utf8'));
/** The tool pointing down, its fingers closing along a direction this many degrees around the upright axis. */
const down = (degrees) => {
  const a = degrees * Math.PI / 180;
  const [x, z] = [new Vector3(Math.cos(a), 0, -Math.sin(a)), new Vector3(0, -1, 0)];
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z));
};
function begin() {
  const task = new GearTask();
  for (const [side, z] of [['left', 0.146], ['right', -0.146]]) { task.active = side; task.carry(new Vector3(0.32, 0.1, z), down(90)); }
  return task;
}
const shut = (task, place, q) => { for (let i = 0; i < 300 && !task.hand.held && !task.hand.tab && !task.hand.stopped; i++) task.close(0.0002, place, q); };
/** Moves the active hand there in small steps, as far as it gets. Returns the events. */
function move(task, to, q) {
  const seen = [];
  const { hand } = task;
  const from = hand.place.clone();
  const parts = Math.ceil(from.distanceTo(to) / 0.0004);
  for (let i = 1; i <= parts; i++) {
    const place = hand.place.clone().add(to.clone().sub(from).divideScalar(parts));
    if (task.settle(place, q) === null) break;
    task.carry(place, q);
    seen.push(...task.update(0.01, true));
  }
  return seen;
}
function hold(task, side) {
  task.active = side;
  const at = task.tab(side === 'left' ? 1 : -1);
  move(task, new Vector3(at.x, 0.06, at.z), down(90));
  move(task, new Vector3(at.x, HOLDER.base + 0.003, at.z), down(90));
  shut(task, task.hand.place.clone(), down(90));
  assert.ok(task.hand.tab);
}
function free(task, side) {
  task.active = side;
  for (let i = 0; i < 40; i++) task.close(-0.0002, task.hand.place, task.hand.turn);
  const out = task.hand.place.clone().setY(0.06);
  move(task, out, task.hand.turn);
  move(task, out.clone().setZ(side === 'left' ? 0.146 : -0.146), task.hand.turn);
}
/** Takes a wheel and brings it over its pin, 3 mm up. Returns the tool's place there. */
function fetch(task, i, { off = 0, by = 0 } = {}) {
  const w = task.wheels[i];
  task.active = w.side;
  const tip = WHEELS[i].hub[0] / 1000 + 0.0019;
  move(task, w.position.clone().setY(0.06), down(90));
  move(task, w.position.clone().add(new Vector3(0, tip, 0)), down(90));
  shut(task, task.hand.place.clone(), down(90));
  assert.equal(task.hand.held, w);
  move(task, task.hand.place.clone().setY(0.06), down(90));
  const pin = task.pin(i);
  move(task, new Vector3(pin.x + off, 0.06, pin.z), down(90));
  const place = new Vector3(pin.x + off, HOLDER.top + tip + 0.003, pin.z);
  move(task, place, down(90));
  if (by) { assert.notEqual(task.settle(place.copy(task.hand.place), down(90 + by)), null); task.carry(place, down(90 + by)); }
  return { place, q: down(90 + by), tip };
}
/** Turn that lets the teeth fit, degrees. */
const fit = (task, i) => (i ? misfit(task.wheels[i - 1], { ...task.wheels[i], position: new Vector3(task.pin(i).x, 0, task.pin(i).z) }) * 36 : 0);
const drop = (task) => { for (let i = 0; i < 20; i++) task.close(-0.0002, task.hand.place, task.hand.turn); const seen = []; for (let i = 0; i < 30; i++) seen.push(...task.update(1 / 60, true)); return seen; };

test('the train turns 60 to 1, its pins stand where the teeth meet, and the wheels clear each other', () => {
  assert.equal((WHEELS[0].teeth / WHEELS[1].leaves) * (WHEELS[1].teeth / WHEELS[2].leaves), 60);
  const apart = (a, b) => Math.hypot(PINS[a].x - PINS[b].x, PINS[a].z - PINS[b].z);
  for (const i of [1, 2]) assert.ok(Math.abs(apart(i - 1, i) - (WHEELS[i - 1].teeth + WHEELS[i].leaves) * MODULE / 2) < 2e-6);
  for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) for (const a of rounds(WHEELS[i])) for (const b of rounds(WHEELS[k])) {
    const meshes = k === i + 1 && a.kind === 'wheel' && b.kind === 'pinion';
    if (a.low < b.top && b.low < a.top && !meshes) assert.ok(apart(i, k) > a.r + b.r, `${i} ${a.kind}, ${k} ${b.kind}`);
  }
});

test('the hands in the task are where the robot model has them', () => {
  const robot = new LabRobot('yumi', specs.yumi);
  robot.set('gripper_r_joint', 0.01);
  const [a, b] = ['r', 'l'].map((s) => robot.links.gripper_r_base.worldToLocal(robot.place(`gripper_r_finger_${s}`)));
  assert.ok(Math.abs(Math.abs(a.x - b.x) - 0.02) < 1e-9);
  assert.ok(TIP - a.z > 0.05 && FINGER.wide < 0.02);
});

test('two hands put all three wheels in place without a mistake', () => {
  const task = begin();
  for (const i of [0, 1, 2]) {
    const helper = WHEELS[i].side === 'left' ? 'right' : 'left';
    hold(task, helper);
    fetch(task, i);
    const by = fit(task, i);
    const { place, tip } = { place: task.hand.place.clone(), tip: WHEELS[i].hub[0] / 1000 + 0.0019 };
    const q = down(90 + by);
    assert.notEqual(task.settle(place, q), null);
    task.carry(place, q);
    move(task, place.clone().setY(HOLDER.top + tip), q);
    assert.ok(task.wheels[i].on, `wheel ${i}`);
    assert.ok(drop(task).includes('seated'), `wheel ${i}`);
    move(task, task.hand.place.clone().setY(0.06), q);
    move(task, new Vector3(0.32, 0.06, i === 1 ? -0.146 : 0.146), q);
    free(task, helper);
  }
  const r = task.result();
  assert.equal(task.state, 'done');
  assert.deepEqual([r.seated, r.misses, r.clashes, r.slips, r.drops, r.bumps], [3, 0, 0, 0, 0, 0]);
  // They turn together, 60 to 1.
  const before = task.wheels.map((w) => w.angle);
  for (let i = 0; i < 100; i++) task.spin(task.wheels[0], task.wheels[0].angle + 0.0005);
  const [a, , c] = task.wheels.map((w, i) => w.angle - before[i]);
  assert.ok(Math.abs(c / a - 60) < 0.1, `${c / a}`);
});

test('nobody holds the holder: it slips away', () => {
  const task = begin();
  const { place, q } = fetch(task, 0);
  const seen = move(task, place.clone().add(new Vector3(0, -0.004, 0)), q);
  assert.ok(seen.includes('slip') && !task.wheels[0].on);
  assert.equal(task.slips, 1);
  assert.ok(Math.abs(task.plate.x - HOLDER.x) > 0.0005);
});

test('beside the pin the wheel stands on it, a little beside it finds its way', () => {
  for (const [off, on] of [[0.0004, false], [0.0001, true]]) {
    const task = begin();
    hold(task, 'right');
    const { place, q } = fetch(task, 0, { off });
    const seen = move(task, place.clone().add(new Vector3(0, -0.004, 0)), q);
    assert.equal(task.wheels[0].on, on);
    assert.equal(seen.includes('miss'), !on);
    if (!on) assert.ok(Math.abs(task.wheels[0].position.y - HOLDER.top - PIN.high) < 1e-6);
  }
});

test('teeth stand on teeth until the wheel is turned, then the wheel before turns along', () => {
  const task = begin();
  Object.assign(task.wheels[0], { on: true, seated: true });
  task.wheels[0].position.set(task.pin(0).x, HOLDER.top, task.pin(0).z);
  hold(task, 'left');
  fetch(task, 1);
  const best = 90 + fit(task, 1);
  let q = down(best + 16);
  const place = task.hand.place.clone();
  task.settle(place, q);
  task.carry(place, q);
  assert.ok(move(task, place.clone().add(new Vector3(0, -0.004, 0)), q).includes('teeth'));
  assert.ok(task.wheels[1].on && !task.touching(task.wheels[1], task.wheels[0]));
  q = down(best + 4);
  move(task, task.hand.place.clone().add(new Vector3(0, -0.004, 0)), q);
  assert.ok(task.touching(task.wheels[1], task.wheels[0]));
  const angle = task.wheels[0].angle;
  const at = task.hand.place.clone();
  for (let by = 5; by <= 12; by++) { task.settle(at, down(best + by)); task.carry(at, down(best + by)); }
  assert.ok(Math.abs((task.wheels[0].angle - angle) * 180 / Math.PI + 1) < 0.01); // 8 degrees, 8 to 1, the other way
});

test('the hands stop before they touch, and a hand that holds the holder stays', () => {
  const task = begin();
  task.active = 'left';
  const seen = move(task, new Vector3(0.32, 0.1, -0.146), down(90));
  assert.ok(seen.includes('hands') || task.events.includes('hands'));
  assert.ok(task.hand.place.z > -0.1);
  const still = begin();
  hold(still, 'right');
  assert.equal(still.settle(still.hand.place.clone().setY(0.05), down(90)), null);
});

test('a second hand that grips the holder off its middle gives way, and can leave again', () => {
  const task = begin();
  hold(task, 'left');
  task.active = 'right';
  const at = task.tab(-1);
  move(task, new Vector3(at.x, 0.06, at.z + 0.001), down(90));
  move(task, new Vector3(at.x, HOLDER.base + 0.003, at.z + 0.001), down(90));
  const plate = task.plate.clone();
  shut(task, task.hand.place.clone(), down(90));
  assert.ok(task.hand.tab);
  assert.ok(task.plate.distanceTo(plate) < 1e-9, 'the other hand keeps the holder in its place');
  assert.ok(Math.abs(task.hand.place.z - at.z) < 1e-6);
  free(task, 'right');
  assert.ok(task.hand.place.y > 0.055);
});

test('YuMi: each arm reaches its tray, its tab and every pin, straight down', () => {
  for (const [side, s, base] of [[1, 'r', 90], [-1, 'l', -90]]) {
    const robot = new LabRobot('yumi', specs.yumi);
    const joints = [1, 2, 7, 3, 4, 5, 6].map((n) => `yumi_joint_${n}_${s}`);
    const rest = joints.map((j) => robot.get(j));
    const tool = new Object3D();
    tool.position.z = TIP;
    robot.links[`gripper_${s}_base`].add(tool);
    assert.ok(robot.travel(tool, new Vector3(0.32, 0.1, side * 0.146), down(base), joints, rest));
    const tray = TRAYS[side > 0 ? 0 : 1];
    for (const p of [{ x: HOLDER.x, z: side * TAB.z }, ...PINS.map((q) => ({ x: HOLDER.x + q.x, z: q.z })), ...WHEELS.filter((w) => (w.side === 'left') === side > 0).map((w) => w.start), tray]) {
      for (const lean of [0, -side * 20, side * 20]) assert.ok(robot.travel(tool, new Vector3(p.x, 0.012, p.z), down(base + lean), joints, rest), `${s} ${p.x} ${p.z} ${lean}`);
    }
  }
  assert.ok(HUB > 0);
});
