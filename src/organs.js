// The moving organs of phase 2: a soft gallbladder on the liver, its duct and its artery. No drawing here.
// Metres. x is the patient's right, y his front, z his head. The origin is where the cystic duct meets the main duct.
import { Line3, Quaternion, Vector3 } from 'three';
import places from './anatomy-places.json' with { type: 'json' };
import { Tissue } from './tissue.js';

const STEP = 1 / 60;
const X = new Vector3(1, 0, 0);
const HINGE = new Vector3(0, 0.01, 0.02); // the liver turns about the entry of its vessels. Ours
const LIFT = 0.9; // radians the liver's edge turns up when the assistant pulls. Ours
const SLACK = { duct: 0.024, artery: 1.25 }; // ours: the atlas duct is 11 mm, too short to learn on. The artery gets a quarter more than its straight course
const DOWN = new Vector3(-0.35, -0.85, -0.4).normalize().multiplyScalar(9.81); // the table is tilted: head up, right side up
export const TEAR = 1.45; // ours, tuned by eye: the duct tears when it is this much longer than at rest
export const TIGHT = 1.2; // ours: a warning before that

const vec = (a) => new Vector3(...a);

/** Where the neck comes to rest after the lift when nobody holds it. A test compares it with the simulation. */
export const HUNG = new Vector3(0.00972, 0.02276, 0.00874);

export class Organs {
  lift = 0; // 0 at rest, 1 when the assistant holds the liver's edge up
  lifting = false;
  torn = false;
  #owed = 0;

  /** The gallbladder's closed mesh, and for each of its points whether it lies on the liver. */
  constructor(positions, indices, bed) {
    this.count = positions.length / 3;
    const at = (i) => vec(positions.subarray(3 * i, 3 * i + 3));
    const all = Array.from({ length: this.count }, (_, i) => at(i));
    const nearest = (p, n) => all.map((q, i) => [q.distanceTo(p), i]).sort((a, b) => a[0] - b[0]).slice(0, n);
    const neck = vec(places.neck);

    const extra = [];
    const edges = [];
    const fixed = [];
    /** A string of points from a fixed place to the gallbladder. */
    const string = (points, length) => {
      const first = this.count + extra.length;
      const ids = points.map((p, i) => { extra.push(p); return first + i; });
      fixed.push(ids[0]);
      for (let i = 1; i < ids.length; i++) edges.push(ids[i - 1], ids[i], length / (ids.length - 1));
      for (const [d, i] of nearest(points.at(-1), 6)) edges.push(ids.at(-1), i, d);
      return ids;
    };
    // The duct bulges forward and to his right, because it is longer than its straight way.
    const bulge = new Vector3(0.6, 0.2, -0.75).normalize();
    this.duct = string(Array.from({ length: 12 }, (_, i) => neck.clone().multiplyScalar(i / 11).addScaledVector(bulge, 0.0085 * Math.sin((Math.PI * i) / 11))), SLACK.duct);
    const course = places.cysticArtery.map(vec);
    this.artery = string(course, SLACK.artery * course.slice(1).reduce((sum, p, i) => sum + p.distanceTo(course[i]), 0));

    this.neckPoints = nearest(neck, 10).map(([, i]) => i);
    this.fundus = nearest(vec(places.fundus), 1)[0][1];
    // The side of the gallbladder that the fatty sheet hangs from, starting at the neck.
    const side = new Vector3(-0.012, 0.004, 0.014);
    this.border = [0, 0.12, 0.24, 0.36].map((t) => nearest(neck.clone().lerp(vec(places.fundus), t).add(side), 1)[0][1]);

    const vertex = all.map((p, i) => i).filter((i) => bed[i] && all[i].distanceTo(neck) > 0.012); // the neck hangs free
    this.anchors = Float32Array.from(vertex.flatMap((i) => all[i].toArray()));
    this.tissue = new Tissue(Float32Array.from([...positions, ...extra.flatMap((p) => p.toArray())]), indices, {
      bed: null, gravity: DOWN.toArray(), links: { vertex, anchor: this.anchors }, edges, fixed, tearStretch: Infinity, // the bed never tears by pulling, only the hook opens it
    });
    this.rest = this.tissue.pos.slice();
    const axis = vec(places.fundus).sub(neck);
    this.lower = vertex.map((i, n) => n).filter((n) => all[vertex[n]].clone().sub(neck).dot(axis) < axis.lengthSq() / 3); // the strands under the lower third
    this.turn = new Quaternion();
  }

  point(i, out = new Vector3()) { return out.fromArray(this.tissue.pos, 3 * i); }

  /** Where a place on the liver is now. */
  onLiver(p, out = new Vector3()) { return out.copy(p).sub(HINGE).applyQuaternion(this.turn).add(HINGE); }

  get neck() {
    const sum = new Vector3();
    for (const i of this.neckPoints) sum.add(this.point(i));
    return sum.divideScalar(this.neckPoints.length);
  }

  /** How far the neck was pulled from where it hung after the lift, in metres. */
  get pull() { return this.hung ? this.neck.sub(HUNG) : new Vector3(); }

  /** The length of the cystic duct, 1 when it is just straight. */
  get strain() {
    let sum = 0;
    for (let i = 1; i < this.duct.length; i++) sum += this.point(this.duct[i]).distanceTo(this.point(this.duct[i - 1]));
    return sum / SLACK.duct;
  }

  /** Angle between the cystic duct and the duct from the liver, in degrees. */
  get angle() { return (this.neck.angleTo(vec(places.mainDuct.at(-1))) * 180) / Math.PI; }

  /** The assistant grips the fundus and starts to pull. */
  startLift() {
    this.lifting = true;
    this.tissue.grabAt(...this.point(this.fundus), 'assistant');
  }

  /** Puts everything where it is after the lift, at once. */
  finishLift() {
    this.startLift();
    while (!this.hung) this.update(STEP);
  }

  /** hand: where the learner's grip has moved to, or null. */
  update(dt, hand = null) {
    if (hand) this.tissue.moveGrab(...hand, 'learner');
    this.#owed = Math.min(this.#owed + dt, 3 * STEP + 1e-9); // a slow computer slows the tissue down
    while (this.#owed >= STEP - 1e-9) {
      this.#owed -= STEP;
      this.#raise();
      this.tissue.step(STEP);
      if (!this.torn && this.strain > TEAR) this.#tear();
    }
  }

  #raise() {
    if (!this.lifting || this.hung) return;
    this.lift = Math.min(1, this.lift + STEP / 4);
    const share = this.lift * this.lift * (3 - 2 * this.lift);
    this.turn.setFromAxisAngle(X, LIFT * share);
    const p = new Vector3();
    for (let n = 0; n < this.anchors.length; n += 3) this.onLiver(p.fromArray(this.anchors, n), p).toArray(this.tissue.linkAnchor, n);
    // Up with the liver, and a little further to the right shoulder.
    this.tissue.moveGrab(...this.onLiver(vec(places.fundus)).add(new Vector3(0.004, 0.002, 0.008).multiplyScalar(share)), 'assistant');
    if (this.lift < 1) return;
    this.settle = (this.settle ?? 0) + 1;
    if (this.settle > 40) this.hung = HUNG.clone(); // not measured here: the learner may be pulling already
  }

  /** The learner's jaws close at a place. Returns 'neck', 'body' or null when nothing is between them. */
  grip(at) {
    let best = [Infinity];
    for (let i = 0; i < this.count; i++) { const d = this.point(i).distanceTo(at); if (d < best[0]) best = [d, i]; }
    if (best[0] > 0.008) return null;
    const p = this.point(best[1]);
    if (!this.tissue.grabAt(...p, 'learner')) return null;
    this.tissue.grabs.learner.offset = p.clone().sub(at);
    return this.point(best[1]).distanceTo(this.neck) < 0.017 ? 'neck' : 'body';
  }

  /** The strands to the liver that a bite of the hook reaches. */
  strandsAt(at, reach) {
    const { linkVertex, linkAnchor, linkAlive } = this.tissue;
    const [strand, p] = [new Line3(), new Vector3()];
    return [...linkVertex.keys()].filter((n) => {
      if (!linkAlive[n]) return false;
      strand.set(this.point(linkVertex[n], strand.start), strand.end.fromArray(linkAnchor, 3 * n));
      return strand.closestPointToPoint(at, true, p).distanceTo(at) < reach;
    });
  }

  strandMiddle(n) { return this.point(this.tissue.linkVertex[n]).add(new Vector3().fromArray(this.tissue.linkAnchor, 3 * n)).divideScalar(2); }

  /** The nearest strand under the lower third that still holds. */
  nextStrand(at) {
    const far = (n) => this.strandMiddle(n).distanceTo(at);
    return this.lower.filter((n) => this.tissue.linkAlive[n]).reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  /** Share of the strands under the lower third that are cut. */
  get freed() { return this.lower.filter((n) => !this.tissue.linkAlive[n]).length / this.lower.length; }

  /** How deep a place is inside the gallbladder, in metres, measured to its nearest point. 0 outside. */
  depthIn(at) {
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    let near = Infinity;
    for (let i = 0; i < this.count; i++) near = Math.min(near, this.point(i, a).distanceTo(at));
    // Seen from inside, the closed surface fills the whole sphere around the place. This also holds near folds, where the direction of the surface misleads.
    let sphere = 0;
    const { tris } = this.tissue;
    for (let t = 0; t < tris.length; t += 3) {
      this.point(tris[t], a).sub(at); this.point(tris[t + 1], b).sub(at); this.point(tris[t + 2], c).sub(at);
      const [x, y, z] = [a.length(), b.length(), c.length()];
      const below = x * y * z + a.dot(b) * z + a.dot(c) * y + b.dot(c) * x;
      sphere += 2 * Math.atan2(a.dot(b.cross(c)), below);
    }
    return sphere > 2 * Math.PI ? near : 0;
  }

  /** at: where the jaws are now. */
  pullTo(at, dt) { this.update(dt, this.tissue.grabs.learner ? at.clone().add(this.tissue.grabs.learner.offset) : null); }

  release() { this.tissue.release('learner'); }

  /** The duct gives way where it joins the main duct. */
  #tear() {
    this.torn = true;
    this.tissue.invMass[this.duct[0]] = 1;
    this.hole = new Vector3();
    // The loose end shrinks back towards the gallbladder. How far is ours
    const { edges, edgeRest } = this.tissue;
    const duct = new Set(this.duct);
    for (let n = 0; n < edgeRest.length; n++) if (duct.has(edges[2 * n]) && duct.has(edges[2 * n + 1])) edgeRest[n] *= 0.35;
  }
}
