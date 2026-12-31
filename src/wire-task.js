// The wire tracing task, without drawing: the wire, the ring, what counts as a touch, and the measurements. Metres, in the room, y up.
import { Vector3 } from 'three';

/** Raise this when a rule or a measurement changes, so old results are not compared with new ones. */
export const VERSION = 1;

// Length of the five straight pieces and the ring's opening: from the hot-wire test of Varga et al. 2026 (SOURCES.md). The bends and thicknesses are ours.
const PIECES = [0.04, 0.03, 0.05, 0.05, 0.04];
const BENDS = [[0, 0], [45, 0], [0, 30], [-40, 0], [0, -25]]; // degrees up, and towards the viewer
export const RING = { opening: 0.02, thick: 0.0025 };
export const WIRE = { thick: 0.003, sleeve: 0.028, start: new Vector3(0.5, 0.2, 0.105) };
const ROUND = 0.006; // how far from a corner the wire starts to bend
const STEP = 0.0005;
const TOUCH = 0.00005; // closer than this is a touch
const APART = 0.0004; // and it ends at this gap, so one long scrape counts once
const REACH = (RING.opening + RING.thick) / 2; // from the ring's middle to the middle of its metal
const NEAR = (RING.thick + WIRE.thick) / 2;

/** The wire's middle line as points STEP apart. s: metres from the end of the first sleeve. index: the other way round. pieces, bends: another wire, for the training of the AI. The learner sees it run from left to right. */
export function bendWire(pieces = PIECES, bends = BENDS) {
  const ways = bends.map(([up, near]) => {
    const [u, n] = [up * Math.PI / 180, near * Math.PI / 180];
    return new Vector3(Math.cos(u) * Math.sin(n), Math.sin(u), -Math.cos(u) * Math.cos(n));
  });
  const corners = [WIRE.start.clone().addScaledVector(ways[0], -WIRE.sleeve)];
  pieces.forEach((length, i) => corners.push(corners.at(-1).clone().addScaledVector(ways[i], length + (i === 0 || i === 4 ? WIRE.sleeve : 0))));
  const line = [corners[0]];
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b] = [corners[i].clone().addScaledVector(ways[i - 1], -ROUND), corners[i].clone().addScaledVector(ways[i], ROUND)];
    for (let t = 0; t <= 1; t += 1 / 24) line.push(a.clone().lerp(corners[i], t).lerp(corners[i].clone().lerp(b, t), t));
  }
  line.push(corners.at(-1));
  const points = [line[0].clone()];
  let rest = STEP;
  for (let i = 1; i < line.length; i++) {
    const [from, long] = [line[i - 1], line[i - 1].distanceTo(line[i])];
    let at = rest;
    for (; at <= long; at += STEP) points.push(from.clone().lerp(line[i], at / long));
    rest = at - long;
  }
  return { points, s: (i) => i * STEP - WIRE.sleeve, index: (s) => Math.min(points.length - 1, Math.max(0, Math.round((s + WIRE.sleeve) / STEP))), length: points.length * STEP - 2 * WIRE.sleeve };
}

export class WireTask {
  constructor(wire = bendWire()) {
    this.wire = wire;
    this.restart();
  }

  restart() {
    Object.assign(this, { state: 'ready', time: 0, touches: 0, touching: false, touchTime: 0, marks: [], far: 0, offWorst: 0, offSum: 0, offWay: 0 });
    this.at = this.farthest = -WIRE.sleeve / 2;
  }

  /**
   * How the ring lies on the wire. centre, way: the ring's middle, and the direction through its opening.
   * gap: free space between ring and wire, below 0 when they overlap. push: the direction that frees the ring.
   * s: how far along the wire it is, or null when the wire does not go through it. off: distance of the wire from the ring's middle.
   */
  measure(centre, way) {
    const { points } = this.wire;
    const [d, flat] = [new Vector3(), new Vector3()];
    let [nearest, s, off, before, index] = [Infinity, null, Infinity, null, 0];
    const push = new Vector3();
    for (let i = 0; i < points.length; i++) {
      d.subVectors(points[i], centre);
      if (d.lengthSq() > 0.0016) { before = null; continue; } // more than 4 cm away
      const through = d.dot(way);
      flat.copy(d).addScaledVector(way, -through);
      const wide = flat.length();
      const near = Math.hypot(wide - REACH, through);
      if (near < nearest) {
        [nearest, index] = [near, i];
        push.copy(flat).multiplyScalar(REACH / (wide || 1)).sub(d).normalize();
      }
      if (before !== null && before * through <= 0 && wide < REACH && wide < off) [s, off] = [this.wire.s(i), wide];
      before = through;
    }
    return { gap: nearest - NEAR, push, s, off, touchedAt: this.wire.s(index), index };
  }

  /** Moves centre out of the wire, as an arm that feels a force gives way. Returns the measurement there, or null when the ring cannot be there. */
  settle(centre, way) {
    for (let round = 0; round < 12; round++) {
      const m = this.measure(centre, way);
      if (m.s === null || Math.abs(m.s - this.at) > 0.012 || m.s < -WIRE.sleeve + 0.006 || m.s > this.wire.length + WIRE.sleeve - 0.006) return null;
      if (m.gap >= -1e-6) return m;
      centre.addScaledVector(m.push, 1e-6 - m.gap);
    }
    return null;
  }

  /** One frame with the ring where settle left it. Returns what happened: 'start', 'touch', 'done' or null. */
  update(dt, { gap, s, off, touchedAt, index }) {
    const { length } = this.wire;
    const moved = Math.abs(s - this.at);
    this.at = s;
    const bare = touchedAt >= 0 && touchedAt <= length; // the sleeves at the ends do not conduct
    const wasTouching = this.touching;
    this.touching = this.state !== 'done' && bare && gap < (wasTouching ? APART : TOUCH);
    if (this.state === 'done') return null;
    let event = null;
    if (this.state === 'ready' && s > 0) { this.state = 'running'; event = 'start'; }
    if (this.state !== 'running') { this.touching = false; return event; }
    this.time += dt;
    this.farthest = Math.max(this.farthest, Math.min(s, length));
    if (s >= 0 && s <= length) {
      this.offSum += off * moved;
      this.offWay += moved;
      this.offWorst = Math.max(this.offWorst, off);
    }
    if (this.touching) this.touchTime += dt;
    if (this.touching && !wasTouching) { this.touches += 1; this.marks.push(index); event = 'touch'; }
    if (s >= length) { this.state = 'done'; this.touching = false; event = 'done'; }
    return event;
  }

  /** Millimetres and seconds. */
  result() {
    const { touches, touchTime, time, offSum, offWay, offWorst } = this;
    return { task: 'wire', version: VERSION, touches, touchTime, time, offMean: 1000 * offSum / (offWay || 1), offWorst: 1000 * offWorst };
  }
}
