import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
import { DRIVEN, RobotArm } from '../src/robot-arm.js';
import { KEYS, PAD, gamepadSpeeds, readSpeeds } from '../src/robot-input.js';

const specs = JSON.parse(readFileSync(new URL('../src/robot-joints.json', import.meta.url)));

// Repeatable random numbers, so a failure can be reproduced.
let seed = 1;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
function randomPose(arm) {
  for (const name of DRIVEN) {
    if (!arm.has(name)) continue;
    const [lo, hi] = arm.joints[name].limit;
    arm.set(name, lo + (hi - lo) * random());
  }
}

/** One row of modified Denavit-Hartenberg values, as the dVRK controller defines it. */
const dh = (alpha, a, theta, d) => new Matrix4().makeRotationX(alpha)
  .multiply(new Matrix4().makeTranslation(a, 0, 0))
  .multiply(new Matrix4().makeRotationZ(theta))
  .multiply(new Matrix4().makeTranslation(0, 0, d));

// The controller's own simpler model, copied from sawIntuitiveResearchKit:
// share/kinematic/PSM_Si.json and share/tool/PERMANENT_CAUTERY_HOOK_420183.json.
function controllerTip(q) {
  const H = 1.5708;
  return [
    dh(H, 0, q.yaw + H, 0),
    dh(-H, 0, q.pitch - H, 0),
    dh(H, 0, 0, q.insertion - 0.4826),
    dh(0, 0, q.roll, 0.4670),
    dh(-H, 0, q.wrist_pitch - H, 0),
    dh(-H, 0.0093, q.wrist_yaw - H, 0),
  ].reduce((all, one) => all.multiply(one), new Matrix4());
}

for (const name of ['hook', 'maryland']) {
  test(`${name}: the shaft passes through the remote centre in 500 random poses`, () => {
    const arm = new RobotArm(specs[name]);
    for (let i = 0; i < 500; i++) {
      randomPose(arm);
      assert.ok(arm.remoteCentreError() < 1e-5, `off by ${arm.remoteCentreError() * 1000} mm`);
    }
  });
}

test('the physical linkage puts the tip where the dVRK controller model says', () => {
  const arm = new RobotArm(specs.hook);
  for (let i = 0; i < 500; i++) {
    randomPose(arm);
    const q = Object.fromEntries(DRIVEN.filter((n) => arm.has(n)).map((n) => [n, arm.get(n)]));
    const expected = new Vector3().setFromMatrixPosition(controllerTip(q));
    const off = arm.worldPosition('PSM1_tool_tip_link').distanceTo(expected);
    assert.ok(off < 1e-4, `off by ${off * 1000} mm`);
  }
});

test('joints stop at their published limits', () => {
  const arm = new RobotArm(specs.hook);
  assert.equal(arm.set('insertion', 5), 0.29);
  assert.equal(arm.set('pitch', -5), -1.265);
});

test('tip control moves the tip in a straight line and keeps the remote centre', () => {
  const arm = new RobotArm(specs.hook);
  arm.set('insertion', 0.15);
  const start = arm.worldPosition('PSM1_tool_tip_link');
  const step = new Vector3(0.0003, -0.0002, 0.0001);
  for (let i = 0; i < 100; i++) arm.moveTip(step);
  const moved = arm.worldPosition('PSM1_tool_tip_link').sub(start);
  assert.ok(moved.distanceTo(step.clone().multiplyScalar(100)) < 0.0015, `ended ${moved.distanceTo(step.clone().multiplyScalar(100)) * 1000} mm away`);
  assert.ok(arm.remoteCentreError() < 1e-5);
});

test('tip control near the entry point and at the limits stays sane', () => {
  const arm = new RobotArm(specs.hook);
  for (const insertion of [0, 0.0156, 0.29]) {
    arm.set('insertion', insertion);
    for (let i = 0; i < 200; i++) arm.moveTip(new Vector3(0.0005, 0.0005, -0.0005));
    for (const name of ['yaw', 'pitch', 'insertion']) assert.ok(Number.isFinite(arm.get(name)));
  }
});

test('keys and gamepad give the same controls, and a resting stick gives none', () => {
  const pad = { axes: [0.05, -0.08, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) };
  assert.deepEqual(Object.keys(gamepadSpeeds(pad)).sort(), Object.keys(KEYS).sort());
  assert.deepEqual(Object.keys(PAD).sort(), Object.keys(KEYS).sort());
  assert.ok(Object.values(readSpeeds(new Set(), pad)).every((v) => v === 0));
  pad.axes[1] = pad.axes[3] = -1; // both sticks pushed forward
  assert.equal(readSpeeds(new Set(['w']), pad).pitch, 1);
  assert.equal(readSpeeds(new Set(['w', 's']), null).pitch, 0);
  assert.deepEqual([gamepadSpeeds(pad).insertion, gamepadSpeeds(pad).wrist_pitch], [1, 0]);
  pad.buttons[5] = { value: 1 }; // R1 gives the right stick its second job
  assert.deepEqual([gamepadSpeeds(pad).insertion, gamepadSpeeds(pad).wrist_pitch], [0, 1]);
  pad.buttons[7] = { value: 1 };
  assert.equal(gamepadSpeeds(pad).jaw, -1, 'R2 closes, like the key O');
});
