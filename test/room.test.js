import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Vector3 } from 'three';
import { BEDSIDE, BODY, CONSOLE, PORTS, START, TABLE, USE_REACH, tableTilt } from '../src/theatre-layout.js';
import { walk } from '../src/walk.js';

const glb = await readFile(new URL('../public/room.glb', import.meta.url));
const { solids } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12))).scenes[0].extras;

// Every place a person can get to from the door, on a grid, moving only as the page lets them.
const STEP = 0.1;
const key = (x, z) => `${Math.round(x / STEP)},${Math.round(z / STEP)}`;
const reached = new Map([[key(START.x, START.z), [START.x, START.z]]]);
for (const [x, z] of reached.values()) {
  for (const [dx, dz] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
    const next = walk(x, z, dx, dz, BODY, solids);
    if (!reached.has(key(...next))) reached.set(key(...next), next);
  }
}
const places = [...reached.values()];

test('you can walk from the door to the console and to the patient', () => {
  for (const [x, z] of [CONSOLE, BEDSIDE]) assert.ok(places.some(([a, b]) => Math.hypot(a - x, b - z) < USE_REACH), `${x}, ${z}`);
});

test('you cannot leave the room or stand inside the table', () => {
  assert.ok(places.length > 500);
  for (const [x, z] of places) {
    assert.ok(Math.abs(x) < 4.1 && z < 4.4 && z > -5.4, `outside at ${x}, ${z}`);
    assert.ok(Math.abs(x - TABLE.x) > 0.3 || Math.abs(z - TABLE.z) > TABLE.length / 2, `inside the table at ${x}, ${z}`);
  }
});

test('the table tilts the right way, and the robot\'s ports hardly move', () => {
  const tilt = tableTilt(1, 1);
  const move = (x, y, z) => new Vector3(x, y, z).applyMatrix4(tilt).sub(new Vector3(x, y, z));
  assert.ok(move(TABLE.x, 0.9, 1.4).y > 0.08, 'his head goes up');
  assert.ok(move(TABLE.x + 0.2, 0.9, 0.72).y > 0.01 && move(TABLE.x - 0.2, 0.9, 0.72).y < -0.01, 'his right side goes up');
  for (const port of Object.values(PORTS)) assert.ok(move(...port).length() < 0.0085);
});
