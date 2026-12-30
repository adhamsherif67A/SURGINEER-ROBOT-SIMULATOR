import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { BOARD, ChipTask, CLOSED, KINDS, LEAD, opening, pins, PLACES } from '../src/chip-task.js';
import { LabRobot } from '../src/lab-robot.js';

const specs = JSON.parse(readFileSync(new URL('../src/lab-robots.json', import.meta.url), 'utf8'));
const JOINTS = ['shoulder_pan', 'shoulder_lift', 'elbow', 'wrist_1', 'wrist_2', 'wrist_3'];
/** The tool pointing down, its fingers closing along a direction this many degrees around the upright axis. */
const tool = (degrees) => {
  const a = degrees * Math.PI / 180;
  const [x, z] = [new Vector3(Math.cos(a), 0, -Math.sin(a)), new Vector3(0, -1, 0)];
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z));
};
const chip = (task, id) => task.chips.find((c) => c.id === id);
const shut = (task, place, turn) => { for (let i = 0; i < 400 && !task.held && !task.stopped && task.turn < CLOSED; i++) task.close(0.004, place, turn); };
const land = (task) => { const seen = []; for (let i = 0; i < 60; i++) seen.push(...task.update(1 / 60, true)); return seen; };
/** Takes a chip and sets it down. off: metres beside its place, along its pins. bent: degrees. up: metres over the board. */
function set(task, id, { off = 0, bent = 0, up = 0.0002 } = {}) {
  const p = PLACES.find((q) => q.id === id);
  const c = chip(task, id);
  const from = new Vector3(c.position.x, c.position.y + 0.0004, c.position.z);
  shut(task, from, tool(p.start.turn));
  assert.equal(task.held, c);
  const turn = tool(p.turn + bent);
  const way = new Vector3(1, 0, 0).applyQuaternion(tool(p.turn));
  const to = new Vector3(p.x, BOARD.top + 0.0004 + up, p.z).addScaledVector(way, off);
  task.carry(to, turn);
  task.close(-0.01, to, turn);
  assert.equal(task.held, null);
  return land(task);
}

test('the fingers in the task are where the robot model has them', () => {
  const robot = new LabRobot('ur3e', specs.ur3e);
  const inner = new Vector3(0.0377897, 0, 0); // any fixed point of the finger does: it stays parallel
  const place = (turn) => { robot.close(turn); return robot.links.gripper.worldToLocal(robot.links.left_follower.localToWorld((robot.root.updateMatrixWorld(true), inner.clone()))); };
  const [a, b] = [place(0), place(0.6)];
  assert.ok(Math.abs((b.x - a.x) - (opening(0).half - opening(0.6).half)) < 1e-5);
  assert.ok(Math.abs((b.z - a.z) - (opening(0.6).tip - opening(0).tip)) < 1e-5);
  assert.ok(Math.abs(2 * (opening(0).half - opening(CLOSED).half) - 0.085) < 0.002); // the maker's stroke
});

test('the feet of every chip fit on its pads', () => {
  for (const kind of Object.values(KINDS)) {
    const [pads, feet] = [pins(kind), pins(kind, false)];
    assert.equal(pads.length, kind.pins);
    feet.forEach((f, i) => {
      assert.ok(Math.abs(f.x - pads[i].x) < 1e-9 && LEAD < kind.pad[1]);
      assert.ok(Math.abs(f.z - pads[i].z) + kind.foot / 2 < kind.pad[0] / 2);
    });
  }
});

test('three chips set well are good, and the numbers are right', () => {
  const task = new ChipTask();
  for (const { id } of PLACES) assert.ok(set(task, id).includes('set'));
  assert.ok(task.complete);
  const r = task.result();
  assert.ok(r.good === 3 && r.offMean < 0.01 && r.angleMean < 0.01 && r.overWorst < 0.01 && r.drops === 0 && r.grips === 3, JSON.stringify(r));
});

test('beside its place: the pin overhang decides', () => {
  const free = (0.0006 - LEAD) / 2;
  const at = (options) => { const task = new ChipTask(); set(task, 'U1', options); return chip(task, 'U1').report; };
  const good = at({ off: free + 0.2 * LEAD });
  assert.ok(good.good && Math.abs(good.over - 0.2) < 0.01 && Math.abs(good.off - 1000 * (free + 0.2 * LEAD)) < 0.01, JSON.stringify(good));
  assert.equal(at({ off: -free - 0.3 * LEAD }).good, false);
  const bent = at({ bent: 3 });
  assert.ok(Math.abs(bent.angle - 3) < 0.01 && !bent.good);
  const back = at({ bent: 180 });
  assert.ok(back.wrong && !back.good && back.over < 0.01);
});

test('a chip let go too high is a drop', () => {
  const task = new ChipTask();
  assert.ok(set(task, 'U2', { up: 0.01 }).includes('drop'));
  assert.equal(task.drops, 1);
  assert.ok(Math.abs(chip(task, 'U2').position.y - BOARD.top) < 1e-9);
});

test('fingers straighten a chip that is a little crooked, and refuse one that is not, or its pins', () => {
  const c = PLACES[0].start;
  const at = new Vector3(c.x, 0.0024, c.z);
  for (const [lean, event] of [[8, null], [30, 'crooked'], [90, 'pins']]) {
    const task = new ChipTask();
    shut(task, at.clone().add(new Vector3(0, 0, 0.002)), tool(c.turn + lean));
    assert.equal(Boolean(task.held), !event);
    assert.equal(task.stopped, event);
    if (!event) assert.ok(new Vector3(1, 0, 0).applyQuaternion(task.held.quaternion).angleTo(new Vector3(1, 0, 0).applyQuaternion(tool(c.turn + lean))) < 1e-3);
  }
  const high = new ChipTask();
  shut(high, at.clone().setY(0.02), tool(c.turn));
  assert.equal(high.held, null);
});

test('the fingers rest on the bench and cannot go through the board', () => {
  const task = new ChipTask();
  const low = new Vector3(BOARD.x - 0.09, -0.0005, 0.02);
  assert.ok(task.settle(low, tool(90)) !== null && Math.abs(low.y) < 1e-6);
  assert.equal(task.settle(new Vector3(BOARD.x, 0.005, BOARD.z), tool(90)), null);
});

test('UR3e: reaches every place, straight down, at every turn that is needed', () => {
  const robot = new LabRobot('ur3e', specs.ur3e);
  const end = new Object3D();
  robot.links.gripper.add(end);
  for (const p of PLACES) for (const [q, floor] of [[p.start, 0.002], [p, BOARD.top]]) for (const up of [0.06, 0.0002]) {
    end.position.z = opening(0.7).tip;
    const place = new Vector3(q.x, floor + up, q.z);
    assert.ok(robot.reach(end, place, tool(q.turn > 90 ? q.turn - 180 : q.turn), JOINTS), `${p.id} ${place.toArray()}`);
    assert.ok(end.getWorldPosition(new Vector3()).distanceTo(place) < 2e-6);
  }
});
