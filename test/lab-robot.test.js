import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Vector3 } from 'three';
import { LabRobot } from '../src/lab-robot.js';

const specs = JSON.parse(readFileSync(new URL('../src/lab-robots.json', import.meta.url), 'utf8'));
const make = (name) => { const r = new LabRobot(name, specs[name]); r.root.rotation.x = 0; return r; }; // z upwards, as in the papers
const near = (got, want, within = 1e-5) => assert.ok(got.distanceTo(new Vector3(...want)) < within, `${got.toArray()} is not ${want}`);

test('Panda: the hand is where the published lengths put it', () => {
  const r = make('panda');
  for (let i = 1; i < 8; i++) r.joints[`joint${i}`].lower = r.joints[`joint${i}`].upper = undefined; // the straight pose lies outside the limits
  for (let i = 1; i < 8; i++) r.set(`joint${i}`, 0);
  near(r.place('hand'), [0.088, 0, 0.333 + 0.316 + 0.384 - 0.107]);
});

test('UR3e: the flange is where the maker\'s lengths put it', () => {
  const r = make('ur3e');
  for (const j of ['shoulder_pan', 'shoulder_lift', 'elbow', 'wrist_1', 'wrist_2', 'wrist_3']) r.set(j, 0);
  near(r.place('wrist_3'), [0.24355 + 0.2132, 0.13105 + 0.0921, 0.15185 - 0.08535]);
});

test('UR3e gripper: the finger pads meet when closed and stay parallel', () => {
  const r = make('ur3e');
  const width = () => r.place('left_pad').distanceTo(r.place('right_pad'));
  const facing = () => ['left_pad', 'right_pad'].map((p) => { r.place(p); return new Vector3(0, 0, 1).transformDirection(r.links[p].matrixWorld); });
  r.close(0);
  const [open, before] = [width(), facing()];
  r.close(0.8);
  assert.ok(open - width() > 0.08 && open - width() < 0.09, `the stroke is ${open - width()}`); // 85 mm by name
  facing().forEach((d, i) => assert.ok(d.angleTo(before[i]) < 1e-3));
});

test('YuMi: the two arms mirror each other, and limits hold', () => {
  const r = make('yumi');
  const [l, m] = [r.place('gripper_l_base'), r.place('gripper_r_base')];
  near(l, [m.x, -m.y, m.z], 0.005); // the source's own angles differ a little between the arms
  assert.equal(r.set('yumi_joint_2_l', 9), r.joints.yumi_joint_2_l.upper);
  r.set('gripper_r_joint', 0.02);
  assert.equal(r.get('gripper_r_joint_m'), 0.02);
});
