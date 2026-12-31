// Compares the trained AI with a simple controller written by hand, on wires that neither has seen, also with sensing errors and delay.
// node tools/compare-wire.js <brain.json>
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { NEAR, Pilot, RIGHT } from '../src/wire-ai.js';
import { bendWire } from '../src/wire-task.js';
import { exam, randomFrom, randomWire } from './train-wire.js';

/** Goes to a point a little ahead on the wire, and turns the ring to the wire's direction there. The numbers were tuned by hand on other random wires. */
class ByHand {
  steer(dt, task, place, turn) {
    const { points, index } = task.wire;
    const i = index(task.at + 0.006);
    const to = points[i].clone().sub(place).multiplyScalar(170);
    const along = new Vector3().subVectors(points[Math.min(points.length - 1, i + 4)], points[Math.max(0, i - 4)]).normalize();
    const way = new Vector3(0, 1, 0).applyQuaternion(turn);
    if (way.dot(along) < 0) way.negate();
    const spin = way.cross(along).multiplyScalar(8);
    const cut = (v) => Math.max(-1, Math.min(1, v));
    return { yaw: cut(to.dot(RIGHT)), pitch: cut(to.y), insertion: cut(-to.dot(NEAR)), wrist_yaw: cut(-spin.y), wrist_pitch: cut(spin.dot(NEAR)) };
  }
}

const brain = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const from = randomFrom(4242);
const wires = Array.from({ length: 100 }, () => randomWire(from));
for (const [name, trouble] of [['no trouble', {}], ['1 mm error', { shake: 0.001 }], ['2 mm error', { shake: 0.002 }], ['0.1 s delay', { late: 0.1 }], ['0.2 s delay', { late: 0.2 }], ['0.3 s delay', { late: 0.3 }]]) {
  for (const [who, pilotOf] of [['AI', () => new Pilot(brain)], ['by hand', () => new ByHand()]]) console.log(name.padEnd(12), who.padEnd(8), JSON.stringify(exam(pilotOf, wires, { ...trouble, random: randomFrom(7) })));
}
for (const [who, pilotOf] of [['AI', () => new Pilot(brain)], ['by hand', () => new ByHand()]]) console.log('level wire', who.padEnd(8), JSON.stringify(exam(pilotOf, [bendWire()])));
