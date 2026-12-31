// The AI of the wire task: what it senses, and the small network that turns this into speeds. tools/train-wire.js trains it.
import { Quaternion, Vector3 } from 'three';
import { ease, moveTool, partsOf } from './lab-steer.js';
import { WireTask } from './wire-task.js';

export const ACTIONS = ['yaw', 'pitch', 'insertion', 'wrist_yaw', 'wrist_pitch']; // the learner has "Lean" too. It turns the ring in its own plane at the start, so the AI goes without
const AHEAD = [0, 0.01, 0.02, 0.035]; // metres along the wire where it senses the wire
export const SENSES = 3 * AHEAD.length + 3 + 3 + ACTIONS.length + 1;
export const EVERY = 0.05; // seconds between two decisions
export const SPEEDS = { move: 0.04, turn: 0.45 }; // the same as the learner's
export const [NEAR, RIGHT] = [new Vector3(1, 0, 0), new Vector3(0, 0, -1)]; // towards the viewer and to the right, in the room
const [way, along] = [new Vector3(), new Vector3()];

/** What the AI knows: the wire near the ring, how the ring is turned, and its own speeds. All seen from the ring, so a new wire is no surprise. */
export function sense(task, place, turn, speed, gap) {
  const { points, index } = task.wire;
  const here = index(task.at);
  along.subVectors(points[Math.min(points.length - 1, here + 4)], points[Math.max(0, here - 4)]).normalize();
  way.set(0, 1, 0).applyQuaternion(turn);
  if (way.dot(along) < 0) way.negate();
  const out = [];
  for (const s of AHEAD) { const p = points[index(task.at + s)]; out.push((p.x - place.x) / 0.02, (p.y - place.y) / 0.02, (p.z - place.z) / 0.02); }
  out.push(way.x, way.y, way.z, along.x - way.x, along.y - way.y, along.z - way.z);
  for (const name of ACTIONS) out.push(speed[name]);
  out.push(gap / 0.01);
  return out;
}

/** The output of a network. layers: [{ w: weights row by row, b: offsets }], with tanh between them. */
export function think(layers, input) {
  let x = input;
  layers.forEach(({ w, b }, l) => {
    const y = new Array(b.length);
    for (let i = 0; i < b.length; i++) {
      let sum = b[i];
      for (let j = 0; j < x.length; j++) sum += w[i * x.length + j] * x[j];
      y[i] = l < layers.length - 1 ? Math.tanh(sum) : sum;
    }
    x = y;
  });
  return x;
}

export const wishOf = (actions) => Object.fromEntries(ACTIONS.map((name, i) => [name, Math.max(-1, Math.min(1, actions[i]))]));

/** Decides a few times a second and keeps its wish in between. */
export class Pilot {
  constructor(brain) { this.brain = brain; this.reset(); }
  reset() { this.wait = 0; this.wish = wishOf(ACTIONS.map(() => 0)); }
  steer(dt, task, place, turn, speed, gap) {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = Math.max(0, this.wait + EVERY);
      this.wish = wishOf(think(this.brain, sense(task, place, turn, speed, gap)));
    }
    return this.wish;
  }
}

/** A ring without an arm on its own wire: for the training, and for the AI's ring in a race. */
export class FreeRing {
  place = new Vector3();
  turn = new Quaternion();
  constructor(wire) { this.task = new WireTask(wire); this.restart(); }

  /** s: where on the wire it starts. */
  restart(s = null) {
    const { task } = this;
    task.restart();
    if (s !== null) { task.at = s; task.farthest = Math.max(0, s); if (s > 0) task.state = 'running'; }
    const { points, index } = task.wire;
    const i = index(task.at);
    this.place.copy(points[i]);
    this.turn.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3().subVectors(points[Math.min(points.length - 1, i + 3)], points[Math.max(0, i - 3)]).normalize());
    this.speed = Object.fromEntries(ACTIONS.map((name) => [name, 0]));
    this.gap = task.measure(this.place, this.way()).gap;
  }

  way() { return way.set(0, 1, 0).applyQuaternion(this.turn).clone(); }

  /** One frame, the same as the page does with the arm. Returns the event of the task. */
  update(dt, wish) {
    const { task, speed, place, turn } = this;
    let [m, fastest] = [null, 0];
    for (const name of ACTIONS) { speed[name] = ease(speed[name], wish[name], dt); fastest = Math.max(fastest, Math.abs(speed[name])); }
    const parts = partsOf(dt, fastest, SPEEDS.move);
    if (fastest) for (let i = 0; i < parts; i++) {
      const [before, turned] = [place.clone(), turn.clone()];
      moveTool(place, turn, (name) => speed[name] ?? 0, SPEEDS, dt / parts, RIGHT, NEAR);
      const now = task.settle(place, this.way());
      if (!now) { place.copy(before); turn.copy(turned); break; }
      m = now;
    }
    m ??= task.measure(place, this.way());
    this.gap = m.gap;
    return m.s === null ? null : task.update(dt, m);
  }
}
