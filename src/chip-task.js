// The chip placement task, without drawing: chips, pads, the gripper's fingers, what holds a chip, and the measurements. Metres, in the room, y up.
import { Quaternion, Vector3 } from 'three';

/** Raise this when a rule or a measurement changes, so old results are not compared with new ones. */
export const VERSION = 1;

// Sizes from Texas Instruments' drawings DW0016A, DWV0008A and D0008A (SOURCES.md): the middle of the given range, and the greatest height.
// long: the body along the rows of pins. wide: the body across them. span: over the pins. foot: the flat end of a pin. pad: its copper on the board, across and along. rows: between the middles of the two rows of pads.
export const PITCH = 0.00127;
export const LEAD = 0.00041;
export const KINDS = {
  DW0016A: { name: 'SOIC, 16 pins', pins: 16, long: 0.0103, wide: 0.0075, span: 0.0103, high: 0.00265, foot: 0.000835, pad: [0.002, 0.0006], rows: 0.0093 },
  DWV0008A: { name: 'Wide SOIC, 8 pins', pins: 8, long: 0.00585, wide: 0.0075, span: 0.0115, high: 0.0028, foot: 0.00075, pad: [0.0018, 0.0006], rows: 0.0109 },
  D0008A: { name: 'SOIC, 8 pins', pins: 8, long: 0.0049, wide: 0.0039, span: 0.006, high: 0.00175, foot: 0.00084, pad: [0.00155, 0.0006], rows: 0.0054 },
};
/** How far a pin may stick out over its pad, as a share of the pin's width: NASA-STD-8739.2 (1999), for pins of this shape, sideways and at the toe. We use it for the heel too. */
export const LIMIT = 0.25;

// Ours: where things are. A turn is around the upright axis, in degrees. x points to the viewer, z to the viewer's left.
export const BOARD = { x: 0.33, z: -0.07, deep: 0.08, wide: 0.1, base: 0.012, top: 0.0136 };
export const MAT = { x: 0.33, z: 0.095, deep: 0.1, wide: 0.12, top: 0.002 };
export const PLACES = [
  { id: 'U1', kind: 'DW0016A', x: 0.35, z: -0.052, turn: 90, start: { x: 0.35, z: 0.125, turn: 90 } },
  { id: 'U2', kind: 'DWV0008A', x: 0.317, z: -0.052, turn: 90, start: { x: 0.31, z: 0.105, turn: 68 } },
  { id: 'U3', kind: 'D0008A', x: 0.345, z: -0.09, turn: 0, start: { x: 0.352, z: 0.075, turn: 125 } },
];
/** Parts that are already on the board: middle, size along x and z, height. */
export const PARTS = [
  { kind: 'socket', x: 0.33, z: -0.114, dx: 0.036, dz: 0.009, high: 0.0085 },
  { kind: 'can', x: 0.299, z: -0.082, dx: 0.0066, dz: 0.0066, high: 0.0077 },
  { kind: 'can', x: 0.299, z: -0.094, dx: 0.0066, dz: 0.0066, high: 0.0077 },
  { kind: 'resistor', x: 0.3, z: -0.03, dx: 0.0032, dz: 0.0016, high: 0.0006 },
  { kind: 'resistor', x: 0.306, z: -0.03, dx: 0.0032, dz: 0.0016, high: 0.0006 },
  { kind: 'capacitor', x: 0.36, z: -0.027, dx: 0.0032, dz: 0.0016, high: 0.0012 },
  { kind: 'capacitor', x: 0.354, z: -0.027, dx: 0.0032, dz: 0.0016, high: 0.0012 },
];

// The Robotiq 2F-85's fingertips, measured in our model. Its finger swings on two bars, so the tips also move down a little as they close.
export const FINGER = { wide: 0.022, thick: 0.0078, high: 0.026 };
export const CLOSED = 0.8;
/** Half of the opening, and how far the tips are below the flange. turn: of the finger's bars, 0 open to 0.8. */
export const opening = (turn) => ({
  half: 0.005252 + 0.0382079 * Math.cos(turn) - 0.0425003 * Math.sin(turn),
  tip: 0.11675 + 0.0382079 * Math.sin(turn) + 0.0425003 * Math.cos(turn),
});
/** The turn that leaves this half opening. */
export function turnFor(half) {
  let [a, b] = [0, CLOSED];
  for (let i = 0; i < 40; i++) opening((a + b) / 2).half > half ? a = (a + b) / 2 : b = (a + b) / 2;
  return b;
}

const DEGREE = Math.PI / 180;
const CROOKED = 12 * DEGREE; // up to here the closing fingers turn the chip straight
const HOLD = 0.0005; // the least height of chip between the fingers
const RISE = 0.0008; // a step this deep into something lifts the tool, a deeper one is refused
const DROP = 0.002; // let go from higher than this is a drop
const UP = new Vector3(0, 1, 0);

const turned = (degrees) => new Quaternion().setFromAxisAngle(UP, degrees * DEGREE);
/** The turn around the upright axis of something whose x axis this quaternion turns. */
const heading = (q, v = new Vector3(1, 0, 0).applyQuaternion(q)) => Math.atan2(-v.z, v.x);
const fold = (angle, whole) => angle - whole * Math.round(angle / whole);

/** Pads or feet of a chip, in its own frame: x along the body, z across. Pin 1 is at -x, +z. */
export function pins({ pins: count, rows, span, foot }, ofPads = true) {
  const side = count / 2;
  return Array.from({ length: count }, (_, i) => {
    const row = i < side ? 1 : -1;
    const n = i < side ? i : count - 1 - i;
    return { x: (n - (side - 1) / 2) * PITCH, z: row * (ofPads ? rows : span - foot) / 2, row };
  });
}

export class ChipTask {
  constructor() { this.restart(); }

  restart() {
    Object.assign(this, { state: 'ready', time: 0, drops: 0, grips: 0, bends: 0, held: null, turn: 0.35, stopped: null, events: [] });
    this.chips = PLACES.map(({ id, kind, start }) => ({
      id, ...KINDS[kind], position: new Vector3(start.x, MAT.top, start.z), quaternion: turned(start.turn), speed: 0, falling: false, let: 0, report: null,
    }));
  }

  /** Height of what is under a point. except: the chip that does not count. */
  floor(x, z, except = this.held) {
    let top = 0;
    const under = (o, dx, dz, high) => { if (high > top && Math.abs(x - o.x) <= dx / 2 && Math.abs(z - o.z) <= dz / 2) top = high; };
    under(BOARD, BOARD.deep, BOARD.wide, BOARD.top);
    under(MAT, MAT.deep, MAT.wide, MAT.top);
    for (const p of PARTS) under(p, p.dx, p.dz, BOARD.top + p.high);
    for (const c of this.chips) {
      if (c === except || c === this.held) continue;
      const angle = heading(c.quaternion);
      const [dx, dz] = [x - c.position.x, z - c.position.z];
      const [along, across] = [dx * Math.cos(angle) - dz * Math.sin(angle), dx * Math.sin(angle) + dz * Math.cos(angle)];
      if (Math.abs(along) <= c.long / 2 && Math.abs(across) <= c.span / 2) top = Math.max(top, c.position.y + c.high);
    }
    return top;
  }

  /** Free height under the fingertips and the held chip, below 0 when they are inside something. place, turn: the middle between the tips; its x is the way the fingers close, its z points down. */
  room(place, turn, half = opening(this.turn).half) {
    let least = Infinity;
    const p = new Vector3();
    const look = () => { p.applyQuaternion(turn).add(place); least = Math.min(least, p.y - this.floor(p.x, p.z)); };
    for (const side of [-1, 1]) for (const out of [0.00005, FINGER.thick / 2, FINGER.thick]) for (let i = -4; i <= 4; i++) {
      p.set(side * (half + out), i * FINGER.wide / 8, 0);
      look();
    }
    if (this.held) {
      const { long, span } = this.held;
      for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) {
        p.set(i * long / 8, 0, k * span / 8).applyQuaternion(this.held.inTool.turn).add(this.held.inTool.at);
        look();
      }
    }
    return least;
  }

  /** Lifts place out of what is under it, as an arm that rests on something. Returns the free height, or null when the tool would have to go through something. */
  settle(place, turn) {
    for (let round = 0; round < 3; round++) {
      const room = this.room(place, turn);
      if (room >= -1e-9) return room;
      if (room < -RISE) return null;
      place.y -= room;
    }
    return null;
  }

  /** Closes the fingers by this much, or opens them when it is below 0. They stop at a chip and take it, or push it. */
  close(by, place, turn) {
    const next = Math.min(CLOSED, Math.max(0, this.turn + by));
    if (by < 0) {
      if (this.room(place, turn, opening(next).half) < -RISE) return; // something stands beside the finger
      this.turn = next;
      this.stopped = null;
      if (this.held) this.letGo();
      return;
    }
    if (this.held || !by) return;
    let { half } = opening(next);
    const shut = new Vector3(1, 0, 0).applyQuaternion(turn);
    const level = Math.hypot(shut.x, shut.z);
    const way = new Vector3(shut.x, 0, shut.z).normalize();
    const side = new Vector3().crossVectors(UP, way);
    for (const c of this.chips) {
      if (c.falling || level < 0.98 || place.y > c.position.y + c.high - HOLD || place.y < c.position.y - 0.004) continue;
      const from = c.position.clone().sub(place).setY(0);
      const [along, across] = [from.dot(way), from.dot(side)];
      let lean = fold(heading(null, way) - heading(c.quaternion), Math.PI);
      const reach = (a) => (c.long * Math.cos(a) + c.span * Math.abs(Math.sin(a))) / 2;
      if (Math.abs(along) > opening(this.turn).half || Math.abs(across) > FINGER.wide / 2 + c.span / 2 || half >= reach(lean) + Math.abs(along)) continue;
      if (Math.abs(lean) > CROOKED || Math.abs(across) > FINGER.wide / 2) { // stops there
        const why = Math.abs(across) > FINGER.wide / 2 ? 'beside' : Math.abs(lean) > 75 * DEGREE ? 'pins' : 'crooked';
        if (half < reach(lean)) {
          if (this.stopped !== why) { this.events.push(why); if (why === 'pins') this.bends += 1; }
          this.stopped = why;
          return;
        }
      }
      let to = lean;
      for (let i = 0; i < 60 && half < reach(to); i++) to *= 0.8;
      if (half < reach(to)) to = 0;
      c.quaternion.premultiply(new Quaternion().setFromAxisAngle(UP, lean - to));
      half = Math.max(half, c.long / 2);
      const free = Math.max(0, half - reach(to));
      c.position.addScaledVector(way, Math.max(-free, Math.min(free, along)) - along);
      c.report = null;
      if (half <= c.long / 2 + 1e-9) {
        this.turn = turnFor(c.long / 2);
        this.held = c;
        const back = turn.clone().invert();
        c.inTool = { at: c.position.clone().sub(place).applyQuaternion(back), turn: back.multiply(c.quaternion) };
        this.grips += 1;
        this.events.push('grip');
        return;
      }
    }
    this.turn = next;
  }

  /** The tool stands here now. */
  carry(place, turn) {
    if (!this.held) return;
    this.held.position.copy(this.held.inTool.at).applyQuaternion(turn).add(place);
    this.held.quaternion.copy(turn).multiply(this.held.inTool.turn);
  }

  /** Free height under a chip. */
  under(c) {
    let least = Infinity;
    const p = new Vector3();
    for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) {
      p.set(i * c.long / 8, 0, k * c.span / 8).applyQuaternion(c.quaternion).add(c.position);
      least = Math.min(least, p.y - this.floor(p.x, p.z, c));
    }
    return least;
  }

  letGo() {
    const c = this.held;
    this.held = null;
    c.let = this.under(c);
    c.quaternion.setFromAxisAngle(UP, heading(c.quaternion)); // it lands flat
    Object.assign(c, { falling: true, speed: 0 });
  }

  /** One frame. moving: the learner moves the arm. Returns what happened, oldest first. */
  update(dt, moving = false) {
    if (this.state === 'ready' && moving) { this.state = 'running'; this.events.push('start'); }
    if (this.state === 'running') this.time += dt;
    for (const c of this.chips) {
      if (!c.falling) continue;
      c.speed += 9.81 * dt;
      const under = this.under(c);
      if (c.speed * dt < under) { c.position.y -= c.speed * dt; continue; }
      c.position.y -= under;
      c.falling = false;
      c.report = this.judge(c);
      const dropped = c.let > DROP;
      if (dropped) this.drops += 1;
      this.events.push(dropped ? 'drop' : c.report ? 'set' : 'down');
    }
    return this.events.splice(0);
  }

  /** How a chip lies on its pads, or null when it is not there. Millimetres, degrees, and over: how far the worst pin sticks out, as a share of its width. */
  judge(c) {
    const place = PLACES.find((p) => p.id === c.id);
    if (Math.abs(c.position.y - BOARD.top) > 1e-5) return null;
    const back = turned(-place.turn);
    const at = new Vector3(c.position.x - place.x, 0, c.position.z - place.z).applyQuaternion(back);
    if (at.length() > 0.006) return null;
    const full = fold(heading(c.quaternion) - place.turn * DEGREE, 2 * Math.PI);
    const wrong = Math.abs(full) > Math.PI / 2;
    const angle = fold(full, Math.PI);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const pads = pins(c);
    let over = 0;
    pins(c, false).forEach((foot, i) => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const [x, z] = [foot.x + a * LEAD / 2, foot.z + b * c.foot / 2];
        const [dx, dz] = [at.x + x * cos + z * sin - pads[i].x, at.z - x * sin + z * cos - pads[i].z];
        over = Math.max(over, Math.abs(dx) - c.pad[1] / 2, Math.abs(dz) - c.pad[0] / 2);
      }
    });
    over /= LEAD;
    return { off: 1000 * at.length(), angle: Math.abs(angle) / DEGREE, over, wrong, good: !wrong && over <= LIMIT };
  }

  /** Whether every chip lies within the limit. */
  get complete() { return this.chips.every((c) => c.report?.good && c !== this.held); }

  finish() { if (this.state === 'running') this.state = 'done'; }

  /** Millimetres, degrees and seconds. Averages count the chips that lie on their pads. */
  result() {
    const on = this.chips.map((c) => c.report).filter(Boolean);
    const mean = (what) => (on.length ? on.reduce((sum, r) => sum + r[what], 0) / on.length : null);
    const { time, drops, grips, bends } = this;
    return {
      task: 'chips', version: VERSION, good: on.filter((r) => r.good).length, placed: on.length, of: this.chips.length, time, drops, grips, bends,
      offMean: mean('off'), angleMean: mean('angle'), overWorst: on.length ? Math.max(...on.map((r) => r.over)) : null,
    };
  }
}
