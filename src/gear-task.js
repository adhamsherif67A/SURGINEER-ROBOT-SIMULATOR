// The watch gears task, without drawing: three wheels, their pins, two hands, and the measurements. Metres, in the room, y up.
import { Quaternion, Vector3 } from 'three';

/** Raise this when a rule or a measurement changes, so old results are not compared with new ones. */
export const VERSION = 1;

const MM = 0.001;
export const MODULE = 0.2 * MM; // size of a tooth: the width of a wheel divided by its teeth
/**
 * The wheels, all sizes ours. The teeth make the last wheel turn 60 times while the first turns once, as minutes and seconds need: 80 / 10 * 75 / 10.
 * Heights are over the plate when the wheel is in place, in mm: [under, top]. leaves: teeth of the small gear below, which the wheel before drives. hub: what the fingers hold.
 */
export const WHEELS = [
  { id: 'first', name: 'First wheel', teeth: 80, leaves: 0, wheel: [0.6, 1.1], hub: [1.1, 4], side: 'left', start: { x: 0.335, z: 0.146 }, angle: 0.4 },
  { id: 'second', name: 'Second wheel', teeth: 75, leaves: 10, pinion: [0.5, 1.3], wheel: [2, 2.5], hub: [2.5, 6], side: 'right', start: { x: 0.32, z: -0.146 }, angle: 1.1 },
  { id: 'third', name: 'Third wheel', teeth: 60, leaves: 10, pinion: [1.9, 2.7], wheel: [3.4, 3.9], hub: [3.9, 8], side: 'left', start: { x: 0.3, z: 0.146 }, angle: 2 },
];
export const HUB = 1.2 * MM;
export const ARBOR = 0.6 * MM;
export const PIN = { thick: 0.6 * MM, high: 1.5 * MM };
/** The hole under a wheel opens like a funnel: this far beside the pin, it still finds its way. */
export const LEAD_IN = 0.15 * MM;
/** Teeth that meet within this share of a tooth slide into each other. Else they stand on each other. */
export const MESH = 0.2;

// From the middle of the plate. Each pin stands where the wheel before just reaches the small gear.
export const PINS = [{ x: 0.0045, z: 0.0045 }, { x: 0.0045, z: -0.0045 }, { x: -0.0030975, z: -0.0006883 }];
export const HOLDER = { x: 0.34, z: 0, deep: 0.05, wide: 0.216, base: 0.008, top: 0.0095, plate: 0.0185 };
export const TAB = { z: 0.095, deep: 0.014, thick: 0.007, high: 0.012 };
export const TRAYS = [{ x: 0.3175, z: 0.146, deep: 0.075, wide: 0.04, top: 0.004 }, { x: 0.3175, z: -0.146, deep: 0.075, wide: 0.04, top: 0.004 }];
/** Other parts on the plate: middle, how wide, how high. Only to look at, but fingers and wheels cannot go through them. */
export const PARTS = [{ kind: 'barrel', x: -0.0105, z: -0.0095, r: 0.0045, high: 0.0021 }, { kind: 'balance', x: -0.0115, z: 0.0065, r: 0.0042, high: 0.0016 }];

// The hands: ABB's Smart Gripper, measured in our model. Two fingers slide apart, 25 mm each.
export const TIP = 0.1359;
export const FINGER = { wide: 0.0104, thick: 0.0072 };
export const WIDEST = 0.025;
const BODY = { along: 0.0416, across: 0.0345 };

const RISE = 0.0008; // a step this deep into something lifts the tool, a deeper one is refused
const DROP = 0.002; // let go from higher than this is a drop
const CROOKED = 12 * Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const turn = 2 * Math.PI;
const fold = (angle, whole) => angle - whole * Math.round(angle / whole);
const heading = (q, v = new Vector3(1, 0, 0).applyQuaternion(q)) => Math.atan2(-v.z, v.x);
const radius = (teeth) => (teeth * MODULE) / 2;

/** The round parts of a wheel: r, and under and top over its lowest point. */
export function rounds({ teeth, leaves, pinion, wheel, hub }) {
  const list = [{ kind: 'arbor', r: ARBOR, low: 0, top: wheel[0] * MM }, { kind: 'wheel', r: radius(teeth) + MODULE, low: wheel[0] * MM, top: wheel[1] * MM }, { kind: 'hub', r: HUB, low: hub[0] * MM, top: hub[1] * MM }];
  if (pinion) list.push({ kind: 'pinion', r: radius(leaves) + MODULE, low: pinion[0] * MM, top: pinion[1] * MM });
  return list;
}

/** How far the teeth of a small gear are from fitting between those of the wheel that drives it: 0 fits, half a tooth is the most. Places and angles around the upright axis. */
export function misfit(wheel, gear) {
  const towards = Math.atan2(-(gear.position.z - wheel.position.z), gear.position.x - wheel.position.x);
  return fold(((towards - wheel.angle) * wheel.teeth + (towards + Math.PI - gear.angle) * gear.leaves) / turn - 0.5, 1);
}

export class GearTask {
  constructor() { this.restart(); }

  restart() {
    Object.assign(this, { state: 'ready', time: 0, misses: 0, clashes: 0, slips: 0, drops: 0, bumps: 0, contact: null, events: [], active: 'left' });
    this.plate = new Vector3(HOLDER.x, HOLDER.top, HOLDER.z);
    this.hands = Object.fromEntries(['left', 'right'].map((side) => [side, { half: 0.008, held: null, tab: false, stopped: false, place: null, turn: null }]));
    this.wheels = WHEELS.map((w, i) => ({
      ...w, i, parts: rounds(w), position: new Vector3(w.start.x, TRAYS[0].top, w.start.z), angle: w.angle, tilt: new Quaternion(), on: false, seated: false, falling: false, speed: 0, let: 0,
    }));
  }

  get hand() { return this.hands[this.active]; }
  get steady() { return this.hands.left.tab || this.hands.right.tab; }
  pin(i) { return { x: this.plate.x + PINS[i].x, z: this.plate.z + PINS[i].z }; }
  tab(side) { return { x: this.plate.x, z: this.plate.z + (side > 0 ? TAB.z : -TAB.z) }; }

  /** Height of the bench, trays, holder and plate under a point. */
  ground(x, z) {
    let top = 0;
    const box = (o, deep, wide, high) => { if (high > top && Math.abs(x - o.x) <= deep / 2 && Math.abs(z - o.z) <= wide / 2) top = high; };
    for (const t of TRAYS) box(t, t.deep, t.wide, t.top);
    box(this.plate, HOLDER.deep, HOLDER.wide, HOLDER.base);
    for (const s of [-1, 1]) box(this.tab(s), TAB.deep, TAB.thick, HOLDER.base + TAB.high);
    const [dx, dz] = [x - this.plate.x, z - this.plate.z];
    if (Math.hypot(dx, dz) <= HOLDER.plate) top = Math.max(top, HOLDER.top);
    for (const p of PARTS) if (Math.hypot(dx - p.x, dz - p.z) <= p.r) top = Math.max(top, HOLDER.top + p.high);
    return top;
  }

  /** Free height under a wheel at a place, below 0 when it is inside something, and what that is. */
  below(w, at, angle) {
    let [least, why] = [Infinity, null];
    const look = (gap, what) => { if (gap < least) [least, why] = [gap, what]; };
    look(at.y - this.ground(at.x, at.z), 'ground');
    const [disc] = w.parts.filter((p) => p.kind === 'wheel');
    for (let i = 0; i < 12; i++) look(at.y + disc.low - this.ground(at.x + disc.r * Math.cos(i * turn / 12), at.z + disc.r * Math.sin(i * turn / 12)), 'ground');
    PINS.forEach((_, i) => {
      const p = this.pin(i);
      const d = Math.hypot(at.x - p.x, at.z - p.z);
      if (i === w.i && d <= LEAD_IN && w.tilt.w > 0.9995 && (this.steady || w.falling || w.on)) return; // it goes through the hole
      if (this.wheels.some((o) => o !== w && o.on && o.i === i)) return; // hidden in its own wheel
      for (const part of w.parts) if (d < part.r + PIN.thick / 2) look(at.y + part.low - HOLDER.top - PIN.high, d < HUB ? 'pin' : 'ground');
    });
    for (const o of this.wheels) {
      if (o === w || o === this.hands.left.held || o === this.hands.right.held) continue;
      const d = Math.hypot(at.x - o.position.x, at.z - o.position.z);
      for (const a of w.parts) for (const b of o.parts) {
        if (d >= a.r + b.r || at.y + a.top <= o.position.y + b.low) continue;
        const meshes = a.kind === 'pinion' && b.kind === 'wheel' && o.i === w.i - 1 && o.on;
        if (meshes && Math.abs(misfit(o, { ...w, position: at, angle })) <= MESH) continue;
        look(at.y + a.low - o.position.y - b.top, meshes ? 'teeth' : 'wheel');
      }
    }
    return { room: least, why };
  }

  /** Free height under the fingertips of a hand. */
  underTips(place, q, half) {
    let least = Infinity;
    const p = new Vector3();
    for (const side of [-1, 1]) for (const out of [0.00005, FINGER.thick / 2, FINGER.thick]) for (let i = -2; i <= 2; i++) {
      p.set(side * (half + out), i * FINGER.wide / 4, 0).applyQuaternion(q).add(place);
      let floor = this.ground(p.x, p.z);
      for (const o of this.wheels) {
        if (o === this.hands.left.held || o === this.hands.right.held) continue;
        const d = Math.hypot(p.x - o.position.x, p.z - o.position.z);
        for (const part of o.parts) if (d < part.r) floor = Math.max(floor, o.position.y + part.top);
      }
      least = Math.min(least, p.y - floor);
    }
    return least;
  }

  /** Where the held wheel is when the tool stands here. */
  carried(place, q, w = this.hand.held) {
    const at = w.inTool.at.clone().applyQuaternion(q).add(place);
    const whole = q.clone().multiply(w.inTool.turn);
    return { at, whole, angle: heading(whole) };
  }

  /** Whether the two hands would run into each other, and how far apart they are. Both reach down from above, so only their outlines count. */
  bump(place, q) {
    const other = this.hands[this.active === 'left' ? 'right' : 'left'];
    if (!other.place) return { hit: false, apart: Infinity };
    const outline = (at, turned, half) => { // two boxes: the body, and the fingers with their slides
      const x = new Vector3(1, 0, 0).applyQuaternion(turned).setY(0).normalize();
      const y = new Vector3(0, 1, 0).applyQuaternion(turned).setY(0).normalize();
      return [[BODY.along, BODY.across], [half + 0.0245, 0.0114]].map(([a, b]) => ({ at, x, y, a, b }));
    };
    const clear = (p, o) => [p.x, p.y, o.x, o.y].some((way) => {
      const wide = (b) => b.a * Math.abs(b.x.dot(way)) + b.b * Math.abs(b.y.dot(way));
      return Math.abs((p.at.x - o.at.x) * way.x + (p.at.z - o.at.z) * way.z) > wide(p) + wide(o);
    });
    const [mine, theirs] = [outline(place, q, this.hand.half), outline(other.place, other.turn, other.half)];
    return { hit: mine.some((a) => theirs.some((b) => !clear(a, b))), apart: Math.hypot(place.x - other.place.x, place.z - other.place.z) };
  }

  /** Something the learner should know, once for each time it happens. */
  meet(why, count) {
    if (this.contact === why) return;
    this.contact = why;
    if (count) this[count] += 1;
    this.events.push(why);
  }

  /** Lifts place out of what is under the active hand, and leads a wheel along its pin. Returns the free height, or null when the hand cannot be there. */
  settle(place, q) {
    const { hand } = this;
    if (hand.tab) {
      if (place.distanceToSquared(hand.place) < 1e-14 && q.angleTo(hand.turn) < 1e-6) return 0;
      this.meet('holding');
      return null;
    }
    const { hit, apart } = this.bump(place, q);
    if (hit && !(apart > Math.hypot(hand.place.x - this.other.place.x, hand.place.z - this.other.place.z))) {
      this.meet('hands', 'bumps');
      return null;
    }
    for (let round = 0; round < 4; round++) {
      let room = this.underTips(place, q, hand.half);
      let why = null;
      const w = hand.held;
      if (w) {
        const { at, angle, whole } = this.carried(place, q);
        w.tilt.setFromUnitVectors(UP, new Vector3(0, 1, 0).applyQuaternion(whole));
        const pin = this.pin(w.i);
        const beside = Math.hypot(at.x - pin.x, at.z - pin.z);
        if (at.y < HOLDER.top + PIN.high && (w.on || (this.steady && beside <= LEAD_IN && w.tilt.w > 0.9995))) { // the pin leads it
          place.x += pin.x - at.x;
          place.z += pin.z - at.z;
          [at.x, at.z] = [pin.x, pin.z];
        }
        const under = this.below(w, at, angle);
        if (under.room < room) ({ room, why } = under);
      }
      if (room >= -1e-9) {
        if (room > 0.0004) this.contact = null;
        return room;
      }
      if (room < -RISE) return null;
      if (why === 'pin' && !this.steady) this.slip(this.carried(place, q).at);
      else if (why === 'pin') this.meet('miss', 'misses');
      else if (why === 'teeth') this.meet('teeth', 'clashes');
      else if (why === 'wheel') this.meet('order');
      place.y -= room;
    }
    return null;
  }

  get other() { return this.hands[this.active === 'left' ? 'right' : 'left']; }

  /** Nobody holds the holder: a wheel that presses on a pin pushes it away. */
  slip(at) {
    if (this.contact === 'slip') return;
    this.meet('slip', 'slips');
    const pin = this.pin(this.hand.held.i);
    const way = new Vector3(pin.x - at.x, 0, pin.z - at.z);
    if (way.length() < 1e-5) way.set(-1, 0, 0);
    this.shift(way.setLength(0.0008));
  }

  /** Moves the holder with everything on it, at most 6 mm from its place. */
  shift(way) {
    const to = this.plate.clone().add(way);
    to.x = Math.min(HOLDER.x + 0.006, Math.max(HOLDER.x - 0.006, to.x));
    to.z = Math.min(HOLDER.z + 0.006, Math.max(HOLDER.z - 0.006, to.z));
    way.subVectors(to, this.plate);
    this.plate.copy(to);
    for (const w of this.wheels) if (w.on && w !== this.hand.held) w.position.add(way);
  }

  /** Closes the fingers by this much, or opens them when it is below 0. They stop at a hub or a tab and hold it. */
  close(by, place, q) {
    const { hand } = this;
    hand.place ??= place.clone();
    hand.turn ??= q.clone();
    const next = Math.min(WIDEST, Math.max(0, hand.half - by));
    if (by < 0) {
      if (this.underTips(place, q, next) < -RISE && !hand.held && !hand.tab) return; // something stands beside the finger
      hand.half = next;
      hand.stopped = false;
      if (hand.held) this.letGo();
      if (hand.tab) { hand.tab = false; this.events.push('free'); }
      return;
    }
    if (!by || hand.held || hand.tab || hand.stopped) return;
    const shut = new Vector3(1, 0, 0).applyQuaternion(q);
    const way = new Vector3(shut.x, 0, shut.z).normalize();
    const side = new Vector3().crossVectors(UP, way);
    const upright = Math.hypot(shut.x, shut.z) > 0.98;
    const between = (o, low, top) => {
      const from = new Vector3(o.x - place.x, 0, o.z - place.z);
      const [along, across] = [from.dot(way), from.dot(side)];
      return upright && place.y < top - 0.0008 && place.y > low - 0.002 && Math.abs(along) < hand.half && Math.abs(across) < FINGER.wide / 2 ? { along, across } : null;
    };
    for (const w of this.wheels) {
      const hub = w.parts.find((p) => p.kind === 'hub');
      const found = !w.falling && w !== this.other.held && between(w.position, w.position.y + hub.low, w.position.y + hub.top);
      if (!found || next >= HUB + Math.abs(found.along)) continue;
      const free = Math.max(0, next - HUB);
      const push = Math.max(-free, Math.min(free, found.along)) - found.along;
      if (w.on) { place.addScaledVector(way, -push); } // the pin holds it, so the hand gives way
      else w.position.addScaledVector(way, push);
      if (next > HUB) continue;
      hand.half = HUB;
      hand.held = w;
      const back = q.clone().invert();
      w.inTool = { at: w.position.clone().sub(place).applyQuaternion(back), turn: back.multiply(new Quaternion().setFromAxisAngle(UP, w.angle)) };
      w.seated = false;
      this.events.push('grip');
      return;
    }
    for (const s of [-1, 1]) {
      const at = this.tab(s);
      const found = between(at, HOLDER.base, HOLDER.base + TAB.high);
      if (!found) continue;
      const lean = Math.abs(fold(heading(null, way), Math.PI / 2));
      const half = (Math.abs(way.z) > Math.abs(way.x) ? TAB.thick : TAB.deep) / 2;
      if (next >= half + Math.abs(found.along)) continue;
      if (lean > CROOKED) {
        if (next < half * 1.2) { hand.stopped = true; this.events.push('crooked'); return; }
        continue;
      }
      const free = Math.max(0, next - half);
      const push = Math.max(-free, Math.min(free, found.along)) - found.along;
      if (this.other.tab) place.addScaledVector(way, -push); // the other hand holds it, so this hand gives way
      else this.shift(way.clone().multiplyScalar(push));
      if (next > half) continue;
      Object.assign(hand, { half, tab: true, stopped: false });
      hand.place.copy(place);
      hand.turn.copy(q);
      this.events.push('hold');
      return;
    }
    hand.half = next;
  }

  /** The active hand stands here now. */
  carry(place, q) {
    const { hand } = this;
    if (!hand.tab) { hand.place = (hand.place ?? new Vector3()).copy(place); hand.turn = (hand.turn ?? new Quaternion()).copy(q); }
    const w = hand.held;
    if (!w) return;
    const { at, angle, whole } = this.carried(place, q);
    const was = w.on;
    w.position.copy(at);
    w.tilt.setFromUnitVectors(UP, new Vector3(0, 1, 0).applyQuaternion(whole));
    const pin = this.pin(w.i);
    w.on = at.y < HOLDER.top + PIN.high && Math.hypot(at.x - pin.x, at.z - pin.z) < 2e-5;
    if (w.on && !was) this.events.push('on');
    this.spin(w, angle);
  }

  /** Turns a wheel, and the wheels that its teeth reach. */
  spin(w, angle) {
    w.angle = angle;
    for (let { i } = w; i > 0; i--) { // the small gear turns the wheel before it
      const [gear, wheel] = [this.wheels[i], this.wheels[i - 1]];
      if (!this.touching(gear, wheel)) break;
      wheel.angle += misfit(wheel, gear) * turn / wheel.teeth;
    }
    for (let { i } = w; i < 2; i++) { // and the wheel turns the small gear after it
      const [wheel, gear] = [this.wheels[i], this.wheels[i + 1]];
      if (!this.touching(gear, wheel)) break;
      gear.angle += misfit(wheel, gear) * turn / gear.leaves;
    }
  }

  /** Whether a small gear is between the teeth of the wheel before it. */
  touching(gear, wheel) {
    if (!gear.on || !wheel.on) return false;
    const [a, b] = [gear.parts.find((p) => p.kind === 'pinion'), wheel.parts.find((p) => p.kind === 'wheel')];
    return gear.position.y + a.low < wheel.position.y + b.top - 1e-6 && gear.position.y + a.top > wheel.position.y + b.low;
  }

  letGo() {
    const w = this.hand.held;
    this.hand.held = null;
    w.tilt.identity(); // it lands flat
    Object.assign(w, { falling: true, speed: 0 });
    w.let = this.below(w, w.position, w.angle).room;
  }

  /** One frame. moving: the learner moves an arm. Returns what happened, oldest first. */
  update(dt, moving = false) {
    if (this.state === 'ready' && moving) { this.state = 'running'; this.events.push('start'); }
    if (this.state === 'running') this.time += dt;
    for (const w of this.wheels) {
      if (!w.falling) continue;
      w.speed += 9.81 * dt;
      const pin = this.pin(w.i);
      const beside = Math.hypot(w.position.x - pin.x, w.position.z - pin.z);
      const { room, why } = this.below(w, w.position, w.angle);
      if (w.speed * dt < room) { w.position.y -= w.speed * dt; continue; }
      w.position.y -= Math.max(0, room);
      w.falling = false;
      w.on = beside <= LEAD_IN && w.position.y < HOLDER.top + PIN.high - 1e-6;
      if (w.on) { [w.position.x, w.position.z] = [pin.x, pin.z]; this.spin(w, w.angle); }
      w.seated = w.on && w.position.y - HOLDER.top < 1e-5;
      if (w.let > DROP) { this.drops += 1; this.events.push('drop'); } else this.events.push(w.seated ? 'seated' : why === 'teeth' ? 'teeth' : 'down');
      if (w.let <= DROP && !w.seated && why === 'teeth') this.clashes += 1;
    }
    if (this.state === 'running' && this.wheels.every((w) => w.seated && !w.falling) && !this.hands.left.held && !this.hands.right.held) { this.state = 'done'; this.events.push('done'); }
    return this.events.splice(0);
  }

  /** How far a held wheel is beside its pin, in mm, or null. */
  beside() {
    const w = this.hand.held;
    if (!w) return null;
    const pin = this.pin(w.i);
    return 1000 * Math.hypot(w.position.x - pin.x, w.position.z - pin.z);
  }

  /** Seconds and counts. */
  result() {
    const { time, misses, clashes, slips, drops, bumps } = this;
    return { task: 'gears', version: VERSION, seated: this.wheels.filter((w) => w.seated).length, of: 3, time, misses, clashes, slips, drops, bumps };
  }
}
