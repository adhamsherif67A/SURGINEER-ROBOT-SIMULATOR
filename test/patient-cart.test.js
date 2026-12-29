import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { PatientCart } from '../src/patient-cart.js';
import { CART, dockCart } from '../src/theatre-layout.js';

const specs = JSON.parse(readFileSync(new URL('../src/robot-joints.json', import.meta.url)));

test('docking puts every remote centre on its port, in both elbow directions', () => {
  for (const bend of [1, -1]) {
    const cart = new PatientCart(specs);
    cart.root.position.set(1, 0, 2);
    cart.root.rotation.y = 0.7;
    const front = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), 0.7);
    for (const name of ['ECM', 'PSM1', 'PSM2']) {
      const port = cart.root.position.clone().addScaledVector(front, 1.05).setY(0.93);
      assert.ok(cart.dock(name, port, front, bend) < 1e-6, name);
    }
  }
});

test('a port out of reach is reported, not hidden', () => {
  const cart = new PatientCart(specs);
  assert.ok(cart.dock('ECM', new Vector3(4, 0.93, 0), new Vector3(1, 0, 0)) > 1);
});

test('in the theatre every docked arm is on its port and its tip is on target', () => {
  const cart = new PatientCart(specs);
  const report = dockCart(cart);
  for (const [name, { port, tip }] of Object.entries(report)) {
    assert.ok(port < 1e-6, `${name} is ${port} m off its port`);
    assert.ok(tip < 1e-3, `${name} tip is ${tip} m off target`);
    assert.ok(cart.arms[name].remoteCentreError() < 1e-5);
  }
  assert.ok(Object.keys(report).length === 3 && CART.x > 0);
});
