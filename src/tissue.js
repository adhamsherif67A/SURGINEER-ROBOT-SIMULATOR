// Deformable tissue: extended position-based dynamics (XPBD) with small substeps.
// Method: Macklin, Mueller, Chentanez 2016, doi:10.1145/2994258.2994272
// Units are metres and seconds. All particles have mass 1.
// shortcut: stiffness and tear values are tuned by eye, not measured. Replace them with sourced values before teaching with them.
const PARAMS = {
  substeps: 14,
  gravity: -9.81,
  damping: 10, // velocity lost per second, as a rate
  stretch: 2e-7, // XPBD compliance: 0 is rigid
  bend: 4e-7,
  pressure: 1.1, // fills the shape to this multiple of its starting volume
  link: 2e-5,
  tearStretch: 0.008, // a link tears when this much longer than at rest
  grabRadius: 0.007,
  maxGrabSpeed: 0.25,
  maxSpeed: 2,
};

const HALF_LENGTH = 0.04;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const radiusAt = (x) => 0.017 * (1 - 0.35 * clamp(x / HALF_LENGTH, -1, 1));

/** Height of the liver bed under the shape. */
export function bedHeight(x, z) {
  return -(radiusAt(x) + 0.002) + (12 * z * z) / (1 + (z / 0.04) ** 2);
}

/** Turns a unit sphere into the pear-like test shape, in place. */
export function shapeSphere(positions) {
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] * HALF_LENGTH;
    const r = radiusAt(x);
    positions[i] = x;
    positions[i + 1] *= r;
    positions[i + 2] *= r;
  }
}

export class Tissue {
  /**
   * positions: Float32Array xyz of a closed mesh, and after it any extra points, such as the course of a duct. indices: the mesh's triangles.
   * bed: height of the ground at (x, z), or null for none. gravity: metres per second squared. fixed: points that never move.
   * links: { vertex, anchor }, strands to a place outside. edges: [point, point, length, ...] besides those of the mesh.
   */
  constructor(positions, indices, { bed = bedHeight, gravity = [0, PARAMS.gravity, 0], links, edges = [], fixed = [], tearStretch = PARAMS.tearStretch } = {}) {
    this.pos = positions;
    this.prev = positions.slice();
    this.vel = new Float32Array(positions.length);
    this.count = positions.length / 3;
    this.invMass = new Float32Array(this.count).fill(1);
    this.tris = indices;
    this.grad = new Float32Array(positions.length);
    this.grabs = {}; // one for each hand
    Object.assign(this, { bed, gravity, tearStretch });
    this.torn = 0;
    this.cut = 0;
    this.#buildEdges(edges);
    this.#buildLinks(links);
    this.fixed = new Set(fixed);
    for (const i of fixed) this.invMass[i] = 0;
    this.restVolume = this.volume() * PARAMS.pressure;
  }

  #buildEdges(more) {
    const opposite = new Map(); // edge key -> vertices facing that edge
    for (let t = 0; t < this.tris.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = this.tris[t + k];
        const b = this.tris[t + ((k + 1) % 3)];
        const c = this.tris[t + ((k + 2) % 3)];
        const key = Math.min(a, b) * this.count + Math.max(a, b);
        if (opposite.has(key)) opposite.get(key).push(c);
        else opposite.set(key, [c]);
      }
    }
    const edges = [];
    const bends = [];
    for (const [key, facing] of opposite) {
      if (facing.length !== 2) throw new Error('Tissue mesh must be closed');
      edges.push(Math.floor(key / this.count), key % this.count);
      bends.push(...facing);
    }
    this.bends = Uint32Array.from(bends);
    this.edgeRest = Float32Array.from([...this.#restLengths(edges), ...more.filter((_, i) => i % 3 === 2)]);
    this.edges = Uint32Array.from([...edges, ...more.filter((_, i) => i % 3 !== 2)]);
    this.bendRest = this.#restLengths(this.bends);
  }

  #restLengths(pairs) {
    return Float32Array.from({ length: pairs.length / 2 }, (_, i) => this.#distance(pairs[2 * i], pairs[2 * i + 1]));
  }

  #distance(a, b) {
    const p = this.pos;
    return Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);
  }

  /** Connective tissue: strands from the underside down to the liver bed. */
  #buildLinks(given) {
    if (given) {
      this.linkVertex = Uint32Array.from(given.vertex);
      this.linkAnchor = Float32Array.from(given.anchor);
      this.linkRest = Float32Array.from(given.vertex, (i, n) => Math.hypot(...[0, 1, 2].map((c) => this.pos[3 * i + c] - given.anchor[3 * n + c])));
      this.linkAlive = new Uint8Array(given.vertex.length).fill(1);
      return;
    }
    const vertex = [];
    const anchor = [];
    const rest = [];
    for (let i = 0; i < this.count; i++) {
      const [x, y, z] = this.pos.subarray(3 * i, 3 * i + 3);
      const bed = bedHeight(x, z);
      if (y < 0 && y - bed < 0.006) {
        vertex.push(i);
        anchor.push(x, bed, z);
        rest.push(y - bed);
      }
    }
    this.linkVertex = Uint32Array.from(vertex);
    this.linkAnchor = Float32Array.from(anchor);
    this.linkRest = Float32Array.from(rest);
    this.linkAlive = new Uint8Array(vertex.length).fill(1);
  }

  get linksLeft() {
    return this.linkAlive.length - this.torn - this.cut;
  }

  cutLink(i) {
    if (!this.linkAlive[i]) return;
    this.linkAlive[i] = 0;
    this.cut++;
  }

  volume() {
    const { pos: p, tris } = this;
    let v = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = 3 * tris[t], b = 3 * tris[t + 1], c = 3 * tris[t + 2];
      v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
        + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2])
        + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    return v / 6;
  }

  get grab() { return this.grabs.hand ?? null; }

  /** Holds every vertex near a point, until release(). Two hands can hold at once. */
  grabAt(x, y, z, hand = 'hand') {
    this.release(hand);
    const ids = [];
    const offsets = [];
    for (let i = 0; i < this.count; i++) {
      const dx = this.pos[3 * i] - x, dy = this.pos[3 * i + 1] - y, dz = this.pos[3 * i + 2] - z;
      if (this.invMass[i] && dx * dx + dy * dy + dz * dz < PARAMS.grabRadius ** 2) {
        ids.push(i);
        offsets.push(dx, dy, dz);
        this.invMass[i] = 0;
      }
    }
    if (ids.length) this.grabs[hand] = { ids, offsets, at: [x, y, z], target: [x, y, z] };
    return ids.length > 0;
  }

  moveGrab(x, y, z, hand = 'hand') {
    if (this.grabs[hand]) this.grabs[hand].target = [x, y, z];
  }

  release(hand = 'hand') {
    for (const i of this.grabs[hand]?.ids ?? []) this.invMass[i] = 1;
    delete this.grabs[hand];
  }

  step(dt) {
    const h = dt / PARAMS.substeps;
    for (let s = 0; s < PARAMS.substeps; s++) this.#substep(h);
    this.#tearLinks();
  }

  #substep(h) {
    const { pos: p, prev, vel: v, invMass: w } = this;
    const keep = Math.exp(-PARAMS.damping * h);
    for (let i = 0; i < this.count; i++) {
      const k = 3 * i;
      prev[k] = p[k]; prev[k + 1] = p[k + 1]; prev[k + 2] = p[k + 2];
      if (w[i] === 0) continue;
      v[k] += this.gravity[0] * h; v[k + 1] += this.gravity[1] * h; v[k + 2] += this.gravity[2] * h;
      p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
    }
    for (const grab of Object.values(this.grabs)) this.#moveGrabbed(grab, h);
    this.#solvePairs(this.edges, this.edgeRest, PARAMS.stretch / (h * h));
    this.#solvePairs(this.bends, this.bendRest, PARAMS.bend / (h * h));
    this.#solveLinks(PARAMS.link / (h * h));
    this.#solveVolume();
    for (let i = 0; i < this.count; i++) {
      const k = 3 * i;
      if (w[i] === 0) { v[k] = v[k + 1] = v[k + 2] = 0; continue; }
      if (this.bed) p[k + 1] = Math.max(p[k + 1], this.bed(p[k], p[k + 2]));
      const vx = (p[k] - prev[k]) / h * keep;
      const vy = (p[k + 1] - prev[k + 1]) / h * keep;
      const vz = (p[k + 2] - prev[k + 2]) / h * keep;
      const speed = Math.hypot(vx, vy, vz);
      const limit = speed > PARAMS.maxSpeed ? PARAMS.maxSpeed / speed : 1;
      v[k] = vx * limit; v[k + 1] = vy * limit; v[k + 2] = vz * limit;
    }
  }

  #moveGrabbed({ ids, offsets, at, target }, h) {
    const d = [target[0] - at[0], target[1] - at[1], target[2] - at[2]];
    const length = Math.hypot(...d);
    const reach = PARAMS.maxGrabSpeed * h;
    const part = length > reach ? reach / length : 1;
    for (let c = 0; c < 3; c++) at[c] += d[c] * part;
    ids.forEach((id, n) => {
      const x = at[0] + offsets[3 * n], y = at[1] + offsets[3 * n + 1], z = at[2] + offsets[3 * n + 2];
      this.pos[3 * id] = x;
      this.pos[3 * id + 1] = this.bed ? Math.max(y, this.bed(x, z)) : y;
      this.pos[3 * id + 2] = z;
    });
  }

  #solvePairs(pairs, rest, alpha) {
    const { pos: p, invMass: w } = this;
    for (let e = 0; e < rest.length; e++) {
      const i = pairs[2 * e], j = pairs[2 * e + 1];
      const sum = w[i] + w[j];
      if (sum === 0) continue;
      const a = 3 * i, b = 3 * j;
      const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2];
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (length < 1e-9) continue;
      const s = (rest[e] - length) / ((sum + alpha) * length);
      const si = s * w[i], sj = s * w[j];
      p[a] += dx * si; p[a + 1] += dy * si; p[a + 2] += dz * si;
      p[b] -= dx * sj; p[b + 1] -= dy * sj; p[b + 2] -= dz * sj;
    }
  }

  #solveLinks(alpha) {
    const { pos: p, invMass: w, linkAnchor: q } = this;
    for (let n = 0; n < this.linkVertex.length; n++) {
      const i = this.linkVertex[n];
      if (!this.linkAlive[n] || w[i] === 0) continue;
      const a = 3 * i, b = 3 * n;
      const dx = p[a] - q[b], dy = p[a + 1] - q[b + 1], dz = p[a + 2] - q[b + 2];
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (length <= this.linkRest[n]) continue; // strands pull, they never push
      const s = (this.linkRest[n] - length) / ((w[i] + alpha) * length);
      p[a] += dx * s; p[a + 1] += dy * s; p[a + 2] += dz * s;
    }
  }

  #solveVolume() {
    const { pos: p, invMass: w, tris, grad: g } = this;
    g.fill(0);
    let volume = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = 3 * tris[t], b = 3 * tris[t + 1], c = 3 * tris[t + 2];
      const ax = p[a], ay = p[a + 1], az = p[a + 2];
      const bx = p[b], by = p[b + 1], bz = p[b + 2];
      const cx = p[c], cy = p[c + 1], cz = p[c + 2];
      const gx = by * cz - bz * cy, gy = bz * cx - bx * cz, gz = bx * cy - by * cx;
      volume += ax * gx + ay * gy + az * gz;
      g[a] += gx; g[a + 1] += gy; g[a + 2] += gz;
      g[b] += cy * az - cz * ay; g[b + 1] += cz * ax - cx * az; g[b + 2] += cx * ay - cy * ax;
      g[c] += ay * bz - az * by; g[c + 1] += az * bx - ax * bz; g[c + 2] += ax * by - ay * bx;
    }
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const k = 3 * i;
      sum += w[i] * (g[k] * g[k] + g[k + 1] * g[k + 1] + g[k + 2] * g[k + 2]);
    }
    if (sum === 0) return;
    // volume and g both carry a factor 6, so scale the correction by it once.
    const s = (6 * this.restVolume - volume) / sum;
    for (let i = 0; i < this.count; i++) {
      const k = 3 * i, si = s * w[i];
      p[k] += g[k] * si; p[k + 1] += g[k + 1] * si; p[k + 2] += g[k + 2] * si;
    }
  }

  #tearLinks() {
    const { pos: p, linkAnchor: q } = this;
    for (let n = 0; n < this.linkVertex.length; n++) {
      if (!this.linkAlive[n]) continue;
      const a = 3 * this.linkVertex[n], b = 3 * n;
      const length = Math.hypot(p[a] - q[b], p[a + 1] - q[b + 1], p[a + 2] - q[b + 2]);
      if (length > this.linkRest[n] + this.tearStretch) {
        this.linkAlive[n] = 0;
        this.torn++;
      }
    }
  }
}
