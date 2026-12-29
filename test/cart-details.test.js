import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { cartCables } from '../src/cart-details.js';
import { PatientCart } from '../src/patient-cart.js';
import { dockCart } from '../src/theatre-layout.js';

test('cables stay plugged in when an arm moves, and do not stretch out of reason', () => {
  const cart = new PatientCart(JSON.parse(readFileSync(new URL('../src/robot-joints.json', import.meta.url))));
  dockCart(cart);
  const arm = cart.arms.PSM1;
  const cables = cartCables(cart);
  for (const [yaw, pitch, insertion] of [[0, 0, 0.1], [0.6, 0.5, 0.25], [-0.6, -0.5, 0]]) {
    arm.set('yaw', yaw);
    arm.set('pitch', pitch);
    arm.set('insertion', insertion);
    cart.root.updateMatrixWorld(true);
    for (const cable of cables) {
      cable.update();
      const { position } = cable.mesh.geometry.attributes;
      assert.ok(position.array.every(Number.isFinite));
      const sides = 7;
      const middle = (from) => { const sum = new Vector3(); for (let j = 0; j < sides; j++) sum.add(new Vector3().fromBufferAttribute(position, from + j)); return sum.divideScalar(sides); };
      for (const [point, from] of [[cable.points[0], 0], [cable.points.at(-1), position.count - sides]]) {
        assert.ok(middle(from).distanceTo(point.link.localToWorld(new Vector3(...point.at))) < 1e-4);
      }
      let length = 0;
      for (let i = sides; i < position.count; i += sides) length += middle(i).distanceTo(middle(i - sides));
      assert.ok(length > 0.5 && length < 3, `${length} m`);
    }
  }
});
