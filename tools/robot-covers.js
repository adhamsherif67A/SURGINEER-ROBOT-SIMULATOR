// Turns the published outer shapes of the robot into finished-looking covers: rounded edges, panel gaps, screws, buttons and lights.
// The published shapes stay in place to within a few millimetres. Everything added here is our own design, guided by public photos.
import { MeshoptSimplifier } from 'meshoptimizer';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Matrix4, Quaternion, Ray, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';

/** colour (sRGB), roughness, metalness, glow */
export const FINISH = {
  cover: ['#94928b', 0.42, 0],
  slate: ['#6b7073', 0.5, 0],
  joint: ['#4c5053', 0.5, 0.1],
  rubber: ['#17191b', 0.8, 0],
  steel: ['#b4b8bb', 0.28, 1],
  gunmetal: ['#3c3f42', 0.35, 0.9],
  button: ['#e9e9e4', 0.35, 0],
  led: ['#1a55ff', 0.3, 0, 3],
  lens: ['#4a6cab', 0.12, 0, 0.3],
  sticker: ['#b9b8b0', 0.6, 0],
  yellow: ['#e8b90c', 0.6, 0],
};
const SHARP = Math.cos((32 * Math.PI) / 180);

/** Splits every edge longer than a limit. Neighbours are split alike, so no cracks open. */
function subdivide(points, triangles, limit) {
  for (let round = 0; round < 14; round++) {
    const middle = new Map();
    const half = (a, b) => {
      const key = a < b ? a * 1e7 + b : b * 1e7 + a;
      if (middle.has(key)) return middle.get(key);
      const id = points[a].distanceTo(points[b]) > limit ? points.push(points[a].clone().lerp(points[b], 0.5)) - 1 : -1;
      middle.set(key, id);
      return id;
    };
    const next = [];
    for (const [a, b, c] of triangles) {
      const [x, y, z] = [half(a, b), half(b, c), half(c, a)];
      const cut = (x >= 0) + (y >= 0) + (z >= 0);
      if (cut === 0) next.push([a, b, c]);
      else if (cut === 3) next.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]);
      else {
        // Turn the triangle until its cut edges come first.
        let [p, q, r, u, v] = [a, b, c, x, y];
        if (cut === 1) { if (y >= 0) [p, q, r, u] = [b, c, a, y]; else if (z >= 0) [p, q, r, u] = [c, a, b, z]; next.push([p, u, r], [u, q, r]); }
        else { if (x < 0) [p, q, r, u, v] = [b, c, a, y, z]; else if (y < 0) [p, q, r, u, v] = [c, a, b, z, x]; next.push([u, q, v], [p, u, v], [p, v, r]); }
      }
    }
    const done = next.length === triangles.length;
    triangles = next;
    if (done) break;
  }
  return triangles;
}

/** Smooths a shape near its edges. radius: how far from an edge the surface may move. bend: which edges, as the cosine between their two faces. */
function smooth(points, triangles, radius, [least, most], passes) {
  const normals = triangles.map(([a, b, c]) => points[b].clone().sub(points[a]).cross(points[c].clone().sub(points[a])).normalize());
  const sides = new Map();
  triangles.forEach((t, i) => { for (let k = 0; k < 3; k++) { const [a, b] = [t[k], t[(k + 1) % 3]]; const key = a < b ? a * 1e7 + b : b * 1e7 + a; if (sides.has(key)) sides.get(key).faces.push(i); else sides.set(key, { a, b, faces: [i] }); } });
  const near = points.map(() => new Set());
  const chosen = new Set();
  const fixed = new Set();
  for (const { a, b, faces } of sides.values()) {
    near[a].add(b);
    near[b].add(a);
    const bend = faces.length === 2 ? normals[faces[0]].dot(normals[faces[1]]) : -2;
    if (bend < least) { fixed.add(a); fixed.add(b); } else if (bend < most) { chosen.add(a); chosen.add(b); }
  }
  // Distance along the surface from the nearest of these edges.
  const far = new Float32Array(points.length).fill(Infinity);
  let front = [...chosen];
  for (const i of front) far[i] = 0;
  while (front.length) {
    const next = new Set();
    for (const i of front) for (const j of near[i]) { const d = far[i] + points[i].distanceTo(points[j]); if (d < far[j] && d < radius) { far[j] = d; next.add(j); } }
    front = [...next];
  }
  const loose = points.map((_, i) => i).filter((i) => far[i] < radius && !fixed.has(i));
  for (let pass = 0; pass < passes; pass++) {
    const moved = loose.map((i) => {
      const middle = new Vector3();
      for (const j of near[i]) middle.add(points[j]);
      return points[i].clone().lerp(middle.divideScalar(near[i].size), 0.5 * (1 - far[i] / radius));
    });
    loose.forEach((i, k) => points[i].copy(moved[k]));
  }
}

export class Cover {
  /** positions: triangle soup. size: how finely it is divided. radius: rounding of its corners, in metres. */
  constructor(positions, { size = 0.0045, radius = 0.007, finish = 'cover', budget = 4500 } = {}) {
    const welded = mergeVertices(new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)), 2e-5);
    const points = [];
    for (let i = 0; i < welded.attributes.position.count; i++) points.push(new Vector3().fromBufferAttribute(welded.attributes.position, i));
    let triangles = [];
    for (let i = 0; i < welded.index.count; i += 3) { const t = [0, 1, 2].map((k) => welded.index.getX(i + k)); if (new Set(t).size === 3) triangles.push(t); }
    triangles = subdivide(points, triangles, size);
    smooth(points, triangles, 0.012, [SHARP, 0.9995], 12); // flat strips of a round post
    smooth(points, triangles, radius, [-1.5, SHARP], 8); // corners
    this.points = points;
    this.triangles = triangles;
    this.finish = finish;
    this.budget = budget;
    this.regions = []; // [finish, test]: parts of the cover with another finish
    this.added = new Map();
    this.#wrap();
  }

  /** Works out the outward directions and the search tree from the points. */
  #wrap() {
    this.body = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(this.points.flatMap((p) => p.toArray())), 3)).setIndex(this.triangles.flat());
    this.body.computeVertexNormals();
    this.tree = new MeshBVH(this.body.clone());
  }

  /** Gives another finish to what lies beyond all these planes: [direction, distance]. The cover is cut there, for a clean border. */
  region(finish, ...planes) {
    const flat = planes.map(([way, distance]) => ({ n: new Vector3(...way), distance }));
    for (const { n, distance } of flat) {
      const side = this.points.map((p) => { const d = n.dot(p) - distance; return Math.abs(d) < 1e-6 ? 0 : d; });
      const made = new Map();
      const cross = (a, b) => {
        const key = a < b ? a * 1e7 + b : b * 1e7 + a;
        if (!made.has(key)) { made.set(key, this.points.push(this.points[a].clone().lerp(this.points[b], side[a] / (side[a] - side[b]))) - 1); }
        return made.get(key);
      };
      this.triangles = this.triangles.flatMap((t) => {
        const cuts = [0, 1, 2].filter((k) => side[t[k]] * side[t[(k + 1) % 3]] < 0);
        if (!cuts.length) return [t];
        if (cuts.length === 1) { const [a, b, c] = [0, 1, 2].map((k) => t[(cuts[0] + k) % 3]); const m = cross(a, b); return [[a, m, c], [m, b, c]]; }
        const alone = cuts[0] === 0 && cuts[1] === 2 ? 0 : cuts[1]; // the corner between the two cut edges
        const [a, b, c] = [0, 1, 2].map((k) => t[(alone + k) % 3]);
        const [u, v] = [cross(a, b), cross(c, a)];
        return [[a, u, v], [u, b, c], [u, c, v]];
      });
    }
    this.#wrap();
    this.regions.push([finish, (p) => flat.every(({ n, distance }) => n.dot(p) > distance)]);
    return this;
  }

  add(finish, geometry) {
    const g = geometry.index ? geometry : mergeVertices(geometry);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
    if (!this.added.has(finish)) this.added.set(finish, []);
    this.added.get(finish).push(g);
    return this;
  }

  /** First point of the surface met from a place in a direction, with its outward direction. */
  hit(from, way) {
    const hit = this.tree.raycastFirst(new Ray(new Vector3(...from), new Vector3(...way).normalize()), DoubleSide);
    if (!hit) return null;
    const out = hit.face.normal.clone();
    return { at: hit.point, out: out.dot(new Vector3(...way)) > 0 ? out.negate() : out };
  }

  /** Puts a shape on the surface. Its own +z points outwards. up: which way its +y should lean. */
  place(from, way, up, pieces) {
    const spot = this.hit(from, way);
    if (!spot) throw new Error(`Nothing to place on from ${from} towards ${way}`);
    const x = new Vector3(...up).cross(spot.out).normalize();
    const turn = new Matrix4().makeBasis(x, spot.out.clone().cross(x), spot.out).setPosition(spot.at);
    for (const [finish, geometry] of pieces) this.add(finish, geometry.applyMatrix4(turn));
    return this;
  }

  screws(way, ...places) {
    for (const from of places) {
      this.place(from, way, Math.abs(way[2]) > 0.5 ? [0, 1, 0] : [0, 0, 1], [
        ['joint', new CylinderGeometry(0.0034, 0.0034, 0.0012, 12).rotateX(Math.PI / 2)],
        ['rubber', new CircleGeometry(0.0016, 6).translate(0, 0, 0.0007)],
      ]);
    }
    return this;
  }

  /** A round pivot cap: dark ring, metal disc. */
  pivot(from, way, r) {
    return this.place(from, way, Math.abs(way[2]) > 0.5 ? [0, 1, 0] : [0, 0, 1], [
      ['joint', new TorusGeometry(r, r * 0.12, 8, 28)],
      ['steel', new CylinderGeometry(r * 0.82, r * 0.9, 0.0024, 28).rotateX(Math.PI / 2)],
      ['rubber', new CylinderGeometry(r * 0.3, r * 0.3, 0.003, 6).rotateX(Math.PI / 2)],
    ]);
  }

  /** The push button on the arm: black ring, white ring, dark centre. */
  push(from, way) {
    return this.place(from, way, Math.abs(way[2]) > 0.5 ? [0, 1, 0] : [0, 0, 1], [
      ['rubber', new CylinderGeometry(0.0105, 0.0112, 0.002, 28).rotateX(Math.PI / 2)],
      ['button', new CylinderGeometry(0.0084, 0.0088, 0.0036, 28).rotateX(Math.PI / 2)],
      ['joint', new CylinderGeometry(0.005, 0.005, 0.0042, 24).rotateX(Math.PI / 2)],
    ]);
  }

  /** A small warning sticker, without words. */
  sticker(from, way, up) {
    const lines = [0.0045, 0.0015, -0.0015, -0.0045].map((y, i) => ['joint', new BoxGeometry(i === 3 ? 0.008 : 0.012, 0.0008, 0.0002).translate(i === 3 ? 0.003 : 0.005, y, 0.0007)]);
    return this.place(from, way, up, [['sticker', new BoxGeometry(0.028, 0.016, 0.0008)], ['yellow', new CircleGeometry(0.0052, 3).rotateZ(Math.PI / 2).translate(-0.0075, -0.0008, 0.0006)], ...lines]);
  }

  /** A row of ventilation slots. */
  vents(from, way, up, count, w = 0.03, pitch = 0.006) {
    return this.place(from, way, up, Array.from({ length: count }, (_, i) => ['rubber', new BoxGeometry(w, pitch * 0.42, 0.0008).translate(0, (i - (count - 1) / 2) * pitch, 0)]));
  }

  /** A thin dark line where a flat cut meets the surface: a gap between two panels, or a seal when thicker. */
  seam(normal, distance, { where = () => true, width = 0.0011, finish = 'rubber' } = {}) {
    const n = new Vector3(...normal).normalize();
    const { normal: normals } = this.body.attributes;
    const side = this.points.map((p) => n.dot(p) - distance || 1e-9);
    const ends = new Map(); // edge key -> crossing point
    const links = new Map();
    for (const t of this.triangles) {
      const cut = [];
      for (let k = 0; k < 3; k++) {
        const [a, b] = [t[k], t[(k + 1) % 3]].sort((x, y) => x - y);
        if (side[a] > 0 === side[b] > 0) continue;
        const key = a * 1e7 + b;
        if (!ends.has(key)) {
          const s = side[a] / (side[a] - side[b]);
          const at = this.points[a].clone().lerp(this.points[b], s);
          const out = new Vector3().fromBufferAttribute(normals, a).lerp(new Vector3().fromBufferAttribute(normals, b), s).normalize();
          ends.set(key, { at, out });
          links.set(key, []);
        }
        cut.push(key);
      }
      if (cut.length === 2 && where(ends.get(cut[0]).at) && where(ends.get(cut[1]).at)) { links.get(cut[0]).push(cut[1]); links.get(cut[1]).push(cut[0]); }
    }
    const used = new Set();
    const starts = [...links.keys()].sort((a, b) => links.get(a).length - links.get(b).length); // open ends first
    for (const start of starts) {
      if (used.has(start) || !links.get(start).length) continue;
      const line = [];
      for (let at = start; at !== undefined; at = links.get(at).find((k) => !used.has(k))) { used.add(at); line.push(ends.get(at)); }
      const closed = links.get(start).length === 2 && line.length > 3;
      // Leave out points that add nothing.
      const kept = [line[0]];
      for (let i = 1; i < line.length - 1; i++) {
        const last = kept.at(-1);
        const [u, v] = [line[i].at.clone().sub(last.at), line[i + 1].at.clone().sub(line[i].at)];
        if (u.length() > 0.0015 && (u.length() > 0.05 || u.angleTo(v) > 0.05)) kept.push(line[i]);
      }
      kept.push(line.at(-1));
      if (closed) kept.push(line[0]);
      if (kept.length > 2) this.add(finish, strip(kept, width));
    }
    return this;
  }

  /** The finished pieces: [finish, geometry]. */
  finished() {
    const parts = new Map([[this.finish, []], ...this.regions.map(([name]) => [name, []])]);
    for (const t of this.triangles) {
      const middle = t.reduce((sum, i) => sum.addScaledVector(this.points[i], 1 / 3), new Vector3());
      parts.get(this.regions.find(([, test]) => test(middle))?.[0] ?? this.finish).push(...t);
    }
    const out = [];
    const { position, normal } = this.body.attributes;
    evenOut(normal, this.triangles);
    for (const [finish, index] of parts) {
      if (!index.length) continue;
      const target = 3 * Math.max(60, Math.round((this.budget * index.length) / (3 * this.triangles.length)));
      const [kept] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index), position.array, 3, normal.array, 3, [0.5, 0.5, 0.5], null, target, 0.0015, ['LockBorder']);
      out.push([finish, compact(position, normal, kept)]);
    }
    for (const [finish, list] of this.added) out.push([finish, mergeGeometries(list)]);
    // One geometry per finish.
    const merged = new Map();
    for (const [finish, g] of out) merged.set(finish, merged.has(finish) ? mergeGeometries([merged.get(finish), g]) : g);
    return [...merged];
  }
}

/** Averages the surface directions of neighbours that nearly agree. Without it, round posts show faint stripes. */
function evenOut({ array: n, count }, triangles) {
  for (let pass = 0; pass < 14; pass++) {
    const sum = n.slice();
    for (const t of triangles) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [3 * t[k], 3 * t[(k + 1) % 3]];
        if (n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2] < 0.93) continue;
        for (let j = 0; j < 3; j++) { sum[a + j] += n[b + j]; sum[b + j] += n[a + j]; }
      }
    }
    for (let i = 0; i < 3 * count; i += 3) {
      const size = Math.hypot(sum[i], sum[i + 1], sum[i + 2]) || 1;
      for (let j = 0; j < 3; j++) n[i + j] = sum[i + j] / size;
    }
  }
}

function compact(position, normal, index) {
  const place = new Map();
  const [p, n] = [[], []];
  const next = Array.from(index, (i) => {
    if (!place.has(i)) { place.set(i, place.size); p.push(position.getX(i), position.getY(i), position.getZ(i)); n.push(normal.getX(i), normal.getY(i), normal.getZ(i)); }
    return place.get(i);
  });
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(p), 3)).setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)).setIndex(next);
}

/** A low, rounded strip along a line on the surface. */
function strip(line, width) {
  const [p, n, index] = [[], [], []];
  const across = [-1, -0.45, 0.45, 1];
  line.forEach(({ at, out }, i) => {
    const way = line[Math.min(i + 1, line.length - 1)].at.clone().sub(line[Math.max(i - 1, 0)].at).normalize();
    const side = way.cross(out).normalize();
    for (const s of across) {
      const high = Math.abs(s) === 1 ? -0.3 : 0.45;
      p.push(...at.clone().addScaledVector(side, s * width).addScaledVector(out, high * width).toArray());
      n.push(...out.clone().addScaledVector(side, s * 0.8).normalize().toArray());
    }
    if (i) for (let k = 0; k < 3; k++) { const [a, b] = [(i - 1) * 4 + k, i * 4 + k]; index.push(a, a + 1, b, b, a + 1, b + 1); }
  });
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(p), 3)).setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)).setIndex(index);
}

/** The light at the end of the instrument carriage: a clear cap with two blue lamps and a button. */
export function lampPod(cover, at, turn = [0, 0, 0, 1]) {
  const m = new Matrix4().compose(new Vector3(...at), new Quaternion(...turn), new Vector3(1, 1, 1));
  const put = (finish, g) => cover.add(finish, g.applyMatrix4(m));
  put('cover', new RoundedBoxGeometry(0.026, 0.044, 0.022, 3, 0.005));
  put('lens', new SphereGeometry(1, 20, 12).scale(0.013, 0.021, 0.007).translate(0, 0, -0.011));
  for (const y of [-0.012, 0.012]) put('led', new SphereGeometry(0.0042, 12, 8).translate(0, y, -0.0155));
  put('button', new CylinderGeometry(0.0048, 0.0052, 0.004, 20).rotateX(Math.PI / 2).translate(0, 0, -0.0185));
}

const ALONG = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** A raised ring around an axis: the seal between two parts that turn. */
const ring = (c, axis, at, r, thick = 0.0022, name = 'joint') => {
  const g = new TorusGeometry(r, thick, 8, 40);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  if (axis === 'y') g.rotateX(Math.PI / 2);
  return c.add(name, g.translate(...at));
};
/** A tube along y, open at both ends. */
const tubeY = (r, from, to, x) => new CylinderGeometry(r, r, to - from, 28, 1, true).translate(x, (from + to) / 2, 0);

/** A setup link: two round posts with caps, joined by a beam. */
function setupLink({ reach, r0, r1, z0, z1, seals = [] }) {
  return (c) => {
    const near = (x, r) => (p) => Math.hypot(p.x - x, p.y) < r * 1.12;
    for (const [x, r, [lo, hi]] of [[0, r0, z0], [reach, r1, z1]]) {
      c.seam(ALONG.z, hi - 0.014, { where: near(x, r) }).seam(ALONG.z, lo + 0.012, { where: near(x, r), width: 0.0022, finish: 'joint' });
    }
    ring(c, 'z', [reach, 0, z1[0] + 0.001], r1 - 0.0006);
    for (const x of seals) c.seam(ALONG.x, x, { where: (p) => p.x > r0 * 1.1 && p.x < reach - r1 * 1.1 });
    c.screws([0, 1, 0], [reach * 0.3, -0.3, (z0[0] + z0[1]) / 2], [reach * 0.7, -0.3, (z0[0] + z0[1]) / 2]).screws([0, -1, 0], [reach * 0.3, 0.3, (z0[0] + z0[1]) / 2], [reach * 0.7, 0.3, (z0[0] + z0[1]) / 2]);
  };
}

/** Lower half of a setup arm: a box that rides on the column, and a round post. */
function setupPost(top) {
  return (c) => {
    c.region('slate', [[0, 0, -1], 0.165 - top]);
    c.seam(ALONG.z, top - 0.165, { width: 0.0016 }).seam(ALONG.z, top - 0.012, { width: 0.002, finish: 'joint' });
    c.screws([1, 0, 0], [-0.3, 0.05, 0.1], [-0.3, -0.05, 0.1], [-0.3, 0.05, top - 0.22], [-0.3, -0.05, top - 0.22]);
  };
}

const plain = () => {};

/** What is done to each published shape: [options, details]. Positions are in the shape's own frame, in metres. */
export const COVERS = {
  'tower.stl': [{ size: 0.014, radius: 0.012, finish: 'slate', budget: 5000 }, (c) => {
    c.seam(ALONG.z, 1.4, { width: 0.002 });
    c.vents([1, 0, 0.32], [-1, 0, 0], ALONG.z, 9, 0.12, 0.011).vents([-1, 0, 0.32], [1, 0, 0], ALONG.z, 9, 0.12, 0.011);
    for (const x of [1, -1]) c.screws([-x, 0, 0], [x, 0.1, 1.44], [x, -0.1, 1.44], [x, 0.1, 1.52], [x, -0.1, 1.52]);
  }],
  'SUJ_PSM12_L0.stl': [{}, setupPost(0.59)],
  'SUJ_PSM3_L0.stl': [{}, setupPost(0.513)],
  'SUJ_ECM_L0.stl': [{}, setupPost(0.523)],
  'SUJ_PSM12_L1.stl': [{}, setupLink({ reach: 0.458, r0: 0.063, r1: 0.058, z0: [0, 0.145], z1: [0, 0.145] })],
  'SUJ_PSM12_L2.stl': [{}, setupLink({ reach: 0.458, r0: 0.059, r1: 0.054, z0: [-0.086, 0.071], z1: [-0.02, 0.071] })],
  'SUJ_PSM12_L3.stl': [{}, plain],
  'SUJ_PSM3_L1.stl': [{}, setupLink({ reach: 0.34, r0: 0.067, r1: 0.064, z0: [0, 0.144], z1: [-0.133, 0.1] })],
  'SUJ_PSM3_L2.stl': [{}, setupLink({ reach: 0.458, r0: 0.063, r1: 0.058, z0: [-0.07, 0.072], z1: [-0.07, 0.072] })],
  'SUJ_PSM3_L3.stl': [{}, setupLink({ reach: 0.458, r0: 0.059, r1: 0.054, z0: [-0.086, 0.071], z1: [-0.02, 0.071] })],
  'SUJ_PSM3_L4.stl': [{}, plain],
  'SUJ_ECM_L1.stl': [{}, setupLink({ reach: 0.33, r0: 0.064, r1: 0.058, z0: [0, 0.131], z1: [0, 0.131] })],
  'SUJ_ECM_L2.stl': [{}, setupLink({ reach: 0.33, r0: 0.064, r1: 0.058, z0: [0, 0.128], z1: [0, 0.128] })],
  'SUJ_ECM_L3.stl': [{}, plain],
  'USM_base.stl': [{}, (c) => {
    c.region('joint', [ALONG.x, 0.1475]);
    c.seam(ALONG.x, 0.018).seam(ALONG.x, 0.128);
    c.vents([0.072, 1, 0], [0, -1, 0], ALONG.x, 5, 0.034).vents([0.072, -1, 0], [0, 1, 0], ALONG.x, 5, 0.034);
    for (const y of [1, -1]) c.screws([0, -y, 0], [0.03, y, 0.012], [0.03, y, -0.012], [0.116, y, 0.012], [0.116, y, -0.012]);
  }],
  'USM_yaw.stl': [{ size: 0.004 }, (c) => {
    c.region('joint', [ALONG.z, -0.013]);
    c.pivot([-0.071, 0.4, -0.291], [0, -1, 0], 0.017);
    c.seam([0, 0, 1], -0.055).seam([0, 0, 1], -0.235);
  }],
  'USM_pitch.stl': [{ size: 0.004 }, (c) => {
    c.region('joint', [ALONG.z, 0.0655]);
    c.pivot([0, 0, -1], ALONG.z, 0.017).pivot([0.203, 0, -1], ALONG.z, 0.014).pivot([0.203, 0, 1], [0, 0, -1], 0.014);
    c.seam(ALONG.z, 0.046, { where: (p) => p.x < 0.15 });
    c.vents([0.05, -0.055, -1], ALONG.z, ALONG.y, 6, 0.036);
    c.screws(ALONG.z, [-0.02, 0.028, -1], [0.05, 0.028, -1], [0.12, -0.085, -1]).screws([0, 0, -1], [0.05, 0.028, 1], [0.12, -0.085, 1]);
  }],
  'USM_pitch_3.stl': [{ size: 0.004 }, (c) => {
    c.seam(ALONG.z, 0, { width: 0.0009 }); // two half shells
    for (const z of [1, -1]) {
      c.pivot([0.346, 0, z], [0, 0, -z], 0.0135);
      c.push([0.262, -0.068, z], [0, 0, -z]).sticker([0.207, -0.109, z], [0, 0, -z], [0.55, 0.83, 0]);
      c.screws([0, 0, -z], [0.06, -0.09, z], [0.12, -0.13, z], [0.305, -0.04, z]);
    }
  }],
  'USM_pitch_4.stl': [{ size: 0.003, radius: 0.003 }, (c) => {
    c.region('steel', [ALONG.y, 0.0955], [ALONG.x, 0.06]).region('gunmetal', [ALONG.x, 0.0445], [ALONG.y, 0.06]);
    c.add('steel', tubeY(0.0054, 0.172, 0.217, 0.0922)).add('steel', new TorusGeometry(0.0049, 0.0007, 6, 28).rotateX(Math.PI / 2).translate(0.0922, 0.217, 0)).add('steel', new TorusGeometry(0.0072, 0.0028, 8, 28).rotateX(Math.PI / 2).translate(0.0922, 0.1732, 0));
    c.add('rubber', tubeY(0.0056, 0.178, 0.184, 0.0922)); // the mark for the remote centre
    ring(c, 'y', [0.0922, 0.096, 0], 0.0128, 0.0018, 'rubber');
    c.screws([0, 0, -1], [0.035, -0.12, 1], [0.035, 0.06, 1]).screws(ALONG.z, [0.035, -0.12, -1], [0.035, 0.06, -1]);
    c.add('joint', new BoxGeometry(0.02, 0.012, 0.03).translate(0.035, -0.143, 0));
  }],
  'ECM_pitch_3.stl': [{ size: 0.003, radius: 0.002 }, (c) => {
    c.region('steel', [ALONG.x, 0.076], [ALONG.y, 0.12]).region('gunmetal', [ALONG.x, 0.045], [ALONG.y, 0.1]);
    c.add('steel', tubeY(0.0076, 0.184, 0.217, 0.0922)).add('steel', new TorusGeometry(0.0071, 0.0007, 6, 28).rotateX(Math.PI / 2).translate(0.0922, 0.217, 0)).add('rubber', tubeY(0.0078, 0.188, 0.194, 0.0922));
  }],
  'PSM_insertion_1.stl': [{ size: 0.003, radius: 0.0015, finish: 'gunmetal', budget: 700 }, (c) => {
    for (const y of [0.0105, -0.0105]) c.add('steel', new CylinderGeometry(0.0022, 0.0022, 0.2, 10).rotateX(Math.PI / 2).translate(0.0015, y, -0.0015));
  }],
  'PSM_insertion_2.stl': [{ size: 0.002, radius: 0.002, finish: 'joint', budget: 900 }, (c) => {
    lampPod(c, [0.031, 0, -0.054]);
  }],
  'ECM_main_insertion.stl': [{ size: 0.003, radius: 0.002, finish: 'joint', budget: 1500 }, (c) => {
    lampPod(c, [0.042, 0, -0.071]);
  }],
};

/** Finishes one shape. Returns its pieces as { finish, geometry }. */
export function finish(name, positions) {
  const [options, details] = COVERS[name];
  const cover = new Cover(positions, options);
  details(cover);
  return cover.finished().map(([key, geometry]) => ({ finish: key, geometry }));
}
