import assert from 'node:assert/strict';
import test from 'node:test';
import { PORTS } from '../src/theatre-layout.js';
import { Figure } from '../tools/patient-figure.js';

test("the robot's entry points lie on the patient's skin", async () => {
  const figure = await Figure.load();
  for (const [name, port] of Object.entries(PORTS)) {
    const gap = figure.top(port.x, port.z) - port.y;
    assert.ok(Math.abs(gap) < 0.01, `${name}: ${(gap * 1000).toFixed(1)} mm`);
  }
});
