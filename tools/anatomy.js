// Builds public/anatomy.glb: the liver, gallbladder, bile ducts, vessels and bowel that the endoscope sees.
// Usage: node tools/anatomy.js <folder>   The folder holds:
//   bp/    the .obj files of partof_BP3D_4.0_obj_99.zip (BodyParts3D, CC BY 4.0)
//   hub/   3d-vh-m-blood-vasculature.glb of HuBMAP (CC BY 4.0), for the course of the cystic artery
// Metres. x is the patient's right, y his front, z his head. The origin is where the cystic duct meets the main duct.
import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Quaternion, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const FOLDER = process.argv[2];
const PARTS = {
  liver: ['FJ2816', 'FJ2818', 'FJ2819', 'FJ2820', 'FJ2821', 'FJ2822', 'FJ2823', 'FJ2824'], // the eight segments
  gallbladder: ['FJ2817'],
  cysticDuct: ['FJ3080'],
  mainDuct: ['FJ3079', 'FJ3096', 'FJ3123'], // common hepatic and common bile duct, and the two hepatic ducts
  artery: ['FJ3117', 'FJ3081'], // right hepatic artery and the trunk before it
  portal: ['FJ3082'],
  duodenum: ['FJ2573'],
  stomach: ['FJ2564'],
  colon: ['FJ2570'],
};

async function readObj(name) {
  const points = [];
  const tris = [];
  for (const line of (await readFile(path.join(FOLDER, 'bp', `${name}.obj`), 'utf8')).split('\n')) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === 'v') points.push(new Vector3(-rest[0], -rest[1], +rest[2]).multiplyScalar(0.001)); // the atlas has x to his left and y to his back
    if (kind === 'f') {
      const i = rest.map((c) => parseInt(c, 10) - 1);
      for (let k = 2; k < i.length; k++) tris.push([i[0], i[k - 1], i[k]]);
    }
  }
  return { points, tris };
}

const raw = {};
await Promise.all(Object.entries(PARTS).map(async ([name, files]) => { raw[name] = await Promise.all(files.map(readObj)); }));

const allPoints = (name) => raw[name].flatMap((m) => m.points);
/** Two closest points of two parts. */
function nearest(a, b) {
  let best = [Infinity];
  for (const p of a) for (const q of b) { const d = p.distanceToSquared(q); if (d < best[0]) best = [d, p, q]; }
  return { distance: Math.sqrt(best[0]), a: best[1], b: best[2] };
}
const junction = nearest(allPoints('cysticDuct'), allPoints('mainDuct'));
const outlet = nearest(allPoints('cysticDuct'), allPoints('gallbladder'));
const ORIGIN = junction.b.clone();
for (const p of new Set(Object.values(raw).flat().flatMap((m) => m.points))) p.sub(ORIGIN);
console.log('gaps in mm: duct to main duct', (junction.distance * 1000).toFixed(2), 'duct to gallbladder', (outlet.distance * 1000).toFixed(2));

// ------------------------------------------------------------- solid shapes on a grid

/** A grid that is 1 inside the parts and 0 outside, blurred. grow: metres added around them. */
function solid(parts, cell, { grow = 0, blur = 1, carve } = {}) {
  const pad = grow + 4 * cell;
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = lo.clone().negate();
  for (const { points } of parts) for (const p of points) { lo.min(p); hi.max(p); }
  lo.subScalar(pad);
  const n = hi.addScalar(pad).sub(lo).divideScalar(cell).ceil().toArray().map((v) => v + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  let field = new Float32Array(n[0] * n[1] * n[2]);
  for (const { points, tris } of parts) {
    const hits = new Map(); // column (i, j) -> heights where the surface is crossed
    for (const t of tris) {
      const [a, b, c] = t.map((i) => points[i]);
      const [x0, x1] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)];
      const [y0, y1] = [Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y)];
      const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (Math.abs(det) < 1e-14) continue;
      for (let i = Math.ceil((x0 - lo.x) / cell); i <= (x1 - lo.x) / cell; i++) {
        for (let j = Math.ceil((y0 - lo.y) / cell); j <= (y1 - lo.y) / cell; j++) {
          const [x, y] = [lo.x + i * cell + 1.3e-7 - a.x, lo.y + j * cell + 2.1e-7 - a.y]; // a hair aside, so no line hits an edge
          const u = (x * (c.y - a.y) - (c.x - a.x) * y) / det;
          const v = ((b.x - a.x) * y - x * (b.y - a.y)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const key = i + n[0] * j;
          if (!hits.has(key)) hits.set(key, []);
          hits.get(key).push(a.z + u * (b.z - a.z) + v * (c.z - a.z));
        }
      }
    }
    for (const [key, z] of hits) {
      z.sort((p, q) => p - q);
      for (let h = 0; h + 1 < z.length; h += 2) for (let k = Math.ceil((z[h] - lo.z) / cell); k <= (z[h + 1] - lo.z) / cell; k++) field[key + n[0] * n[1] * k] = 1;
    }
  }
  const step = [1, n[0], n[0] * n[1]];
  const smooth = (radius) => {
    for (const s of step) {
      const next = new Float32Array(field.length);
      for (let i = radius * s; i < field.length - radius * s; i++) { let sum = 0; for (let r = -radius; r <= radius; r++) sum += field[i + r * s]; next[i] = sum / (2 * radius + 1); }
      field = next;
    }
  };
  if (grow) { // widen: anything within reach of the shape
    const r = Math.max(1, Math.round(grow / cell));
    smooth(r); smooth(r);
    for (let i = 0; i < field.length; i++) field[i] = field[i] > 0.035 ? 1 : 0;
  }
  if (carve) for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) if (field[at(i, j, k)] && carve(lo.x + i * cell, lo.y + j * cell, lo.z + k * cell)) field[at(i, j, k)] = 0;
  for (let i = 0; i < blur; i++) smooth(1);
  return { field, n, lo, cell, at };
}

/** Surface nets: a smooth closed surface where the grid passes a half. */
function surface({ field, n, lo, cell, at }) {
  const ids = new Map();
  const positions = [];
  const index = [];
  const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, c >> 2]);
  const edges = [];
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) edges.push([a, a | bit]);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const v = corner.map(([x, y, z]) => field[at(i + x, j + y, k + z)] - 0.5);
    if (v.every((s) => s < 0) || v.every((s) => s >= 0)) continue;
    const sum = [0, 0, 0];
    let count = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      for (let c = 0; c < 3; c++) sum[c] += corner[a][c] + t * (corner[b][c] - corner[a][c]);
      count++;
    }
    ids.set(at(i, j, k), positions.length / 3);
    positions.push(lo.x + cell * (i + sum[0] / count), lo.y + cell * (j + sum[1] / count), lo.z + cell * (k + sum[2] / count));
  }
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) axes.forEach((d, axis) => {
    const inside = field[at(i, j, k)] >= 0.5;
    if (inside === (field[at(i + d[0], j + d[1], k + d[2])] >= 0.5)) return;
    const [u, w] = [axes[(axis + 1) % 3], axes[(axis + 2) % 3]];
    const quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([p, q]) => ids.get(at(i - p * u[0] - q * w[0], j - p * u[1] - q * w[1], k - p * u[2] - q * w[2])));
    if (!inside) quad.reverse();
    index.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
  });
  return { positions: Float32Array.from(positions), index: Uint32Array.from(index) };
}

/** Fewer triangles, still closed. */
function simplify({ positions, index }, triangles, error = 0.02) {
  const [kept] = MeshoptSimplifier.simplify(index, positions, 3, 3 * triangles, error);
  const order = new Map();
  const out = [];
  const next = Uint32Array.from(kept, (i) => {
    if (!order.has(i)) { order.set(i, order.size); out.push(...positions.subarray(3 * i, 3 * i + 3)); }
    return order.get(i);
  });
  return { positions: Float32Array.from(out), index: next };
}

/** How open each point is, from 0 in a deep gap to 1. */
function openness({ positions, index }, reach = 0.03) {
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)).setIndex(new BufferAttribute(index.slice(), 1));
  geometry.computeVertexNormals();
  const tree = new MeshBVH(geometry);
  const normals = geometry.attributes.normal;
  const n = new Vector3();
  const ray = new Ray();
  return Float32Array.from({ length: positions.length / 3 }, (_, i) => {
    n.fromBufferAttribute(normals, i);
    let open = 0;
    for (let r = 0; r < 32; r++) {
      const z = 1 - (2 * r + 1) / 32;
      const angle = r * 2.399963;
      ray.direction.set(Math.sqrt(1 - z * z) * Math.cos(angle), Math.sqrt(1 - z * z) * Math.sin(angle), z).add(n).normalize(); // more rays along the normal
      ray.origin.fromArray(positions, 3 * i).addScaledVector(n, 2e-4);
      if (!tree.raycastFirst(ray, DoubleSide, 0, reach)) open++;
    }
    return open / 32;
  });
}

/** The middle line of a tube-like part, from one end to the other, in even steps. */
function middleLine(points, from, to, steps) {
  const along = to.clone().sub(from);
  const length = along.length();
  along.normalize();
  const bins = Array.from({ length: steps }, () => ({ sum: new Vector3(), count: 0 }));
  for (const p of points) {
    const bin = bins[Math.min(steps - 1, Math.max(0, Math.floor((p.clone().sub(from).dot(along) / length) * steps)))];
    bin.sum.add(p);
    bin.count++;
  }
  return bins.filter((b) => b.count).map((b) => b.sum.divideScalar(b.count));
}

// ------------------------------------------------------------- the parts

const gall = allPoints('gallbladder');
const neck = outlet.b; // where the cystic duct leaves the gallbladder
const fundus = gall.reduce((far, p) => (p.distanceTo(neck) > far.distanceTo(neck) ? p : far));


// The cystic artery: its course from HuBMAP, moved and turned so that it starts at the atlas's right hepatic artery and ends at the gallbladder.
const hub = await new NodeIO().read(path.join(FOLDER, 'hub', 'vessels.glb')).catch(() => null)
  ?? await new NodeIO().read(path.join(FOLDER, 'hub', '3d-vh-m-blood-vasculature.glb'));
const node = hub.getRoot().listNodes().find((v) => v.getName() === 'VH_M_cystic_artery');
const course = [];
{
  const p = node.getMesh().listPrimitives()[0].getAttribute('POSITION').getArray();
  for (let i = 0; i < p.length; i += 3) course.push(new Vector3(-p[i], p[i + 2], p[i + 1])); // to right, front, head
}
const start = nearest(allPoints('artery'), [neck.clone().add(new Vector3(0, 0.008, 0.02))]).a; // on the artery, above the neck
const side = nearest(gall, [neck.clone().add(new Vector3(-0.002, 0.012, 0.004))]).a; // on the gallbladder, on the side of the main duct
const spread = (list) => { let best = [0]; for (const a of list) for (const b of list) if (a.distanceTo(b) > best[0]) best = [a.distanceTo(b), a, b]; return best; };
let [, far, near] = spread(course);
if (near.x > far.x) [far, near] = [near, far]; // it leaves the hepatic artery on his left end
const from = near.clone();
const turn = new Quaternion().setFromUnitVectors(far.clone().sub(from).normalize(), side.clone().sub(start).normalize());
const scale = side.distanceTo(start) / far.distanceTo(from);
const cysticArtery = middleLine(course.map((p) => p.clone().sub(from).multiplyScalar(scale).applyQuaternion(turn).add(start)), start, side, 8);
cysticArtery[0].copy(start);
cysticArtery[cysticArtery.length - 1].copy(side);

// ------------------------------------------------------------- landmarks

const UNDER = new Vector3(0, 0.75, 0.66).normalize(); // looking at the underside of the liver, from behind and below
const geometryOf = ({ points, tris }) => new BufferGeometry().setAttribute('position', new BufferAttribute(Float32Array.from(points.flatMap((p) => p.toArray())), 3)).setIndex(tris.flat());
const segments = raw.liver.map((m) => new MeshBVH(geometryOf(m)));
const [segment3, segment4] = [2, 3]; // places in PARTS.liver
/** First point of the liver's underside behind (x, y, z), and the segment it belongs to. */
function touch(x, y, z) {
  const ray = new Ray(new Vector3(x, y, z).addScaledVector(UNDER, -0.12), UNDER);
  return segments.map((tree, i) => ({ hit: tree.raycastFirst(ray, DoubleSide), i })).filter((h) => h.hit).sort((a, b) => a.hit.distance - b.hit.distance).map(({ hit, i }) => ({ point: hit.point, segment: i }))[0];
}
// The atlas liver has no Rouviere's sulcus. This groove is ours: beside the neck, running to his right.
const sulcus = Array.from({ length: 12 }, (_, i) => touch(0.02 + 0.0024 * i, neck.y - 0.004 - 0.0006 * i, neck.z - 0.001 * i)?.point).filter(Boolean);
const groove = new CatmullRomCurve3(sulcus).getPoints(60);
const found = [];
for (let x = -0.075; x < 0.02; x += 0.0015) for (let y = -0.01; y < 0.06; y += 0.0015) { const t = touch(x, y, 0); if (t) found.push(t); }
const low = (list, near) => list.reduce((best, t) => (t.point.distanceTo(near) < best.point.distanceTo(near) ? t : best)).point;
const base4 = low(found.filter((t) => t.segment === segment4), new Vector3(-0.012, 0.02, 0.02));
const border = found.filter((t) => t.segment === segment4 && found.some((o) => o.segment === segment3 && o.point.distanceTo(t.point) < 0.003));
const fissure = low(border, base4);
const duodenum = nearest(allPoints('duodenum'), [neck.clone().add(new Vector3(0, -0.01, -0.02))]).a;
const landmarks = { sulcus: groove[24], segment4: base4, fissure, node: cysticArtery[4].clone().lerp(neck, 0.35), duodenum };

// ------------------------------------------------------------- meshes

const all = (...names) => names.flatMap((name) => raw[name]);
const shapes = {
  liver: simplify(surface(solid(raw.liver, 0.0011, { blur: 2, carve: (x, y, z) => groove.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < 0.0038 ** 2) })), 24000, 0.003),
  gallbladder: simplify(surface(solid(raw.gallbladder, 0.0012, { blur: 2 })), 1300),
  ligament: simplify(surface(solid(all('mainDuct', 'artery', 'portal'), 0.0009, { grow: 0.0025, blur: 3, carve: (x, y, z) => x < -0.014 || z < -0.02 })), 4000), // the sheet of peritoneum around the ducts and vessels. Ours
  mainDuct: simplify(surface(solid(raw.mainDuct, 0.0006)), 2000),
  artery: simplify(surface(solid(raw.artery, 0.0005)), 1600),
  duodenum: simplify(surface(solid(raw.duodenum, 0.0013, { blur: 2 })), 3000),
  stomach: simplify(surface(solid(raw.stomach, 0.002, { blur: 2 })), 3000),
};

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene();
for (const [name, shape] of Object.entries(shapes)) {
  const add = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const primitive = doc.createPrimitive()
    .setAttribute('POSITION', add('VEC3', shape.positions))
    .setIndices(add('SCALAR', shape.positions.length / 3 < 65536 ? Uint16Array.from(shape.index) : shape.index))
    .setAttribute('_OPEN', add('SCALAR', Uint8Array.from(openness(shape), (v) => Math.round(255 * v))).setNormalized(true));
  if (name === 'gallbladder') { // which points lie on the liver
    const tree = new MeshBVH(new BufferGeometry().setAttribute('position', new BufferAttribute(shapes.liver.positions, 3)).setIndex(new BufferAttribute(shapes.liver.index.slice(), 1)));
    const p = new Vector3();
    primitive.setAttribute('_BED', add('SCALAR', Uint8Array.from({ length: shape.positions.length / 3 }, (_, i) => (tree.closestPointToPoint(p.fromArray(shape.positions, 3 * i)).distance < 0.0035 ? 1 : 0))));
  }
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
  console.log(name, shape.index.length / 3, 'triangles');
}
const list = (points) => points.map((p) => p.toArray().map((v) => +v.toFixed(5)));
const hilum = middleLine(allPoints('mainDuct').filter((p) => p.z > 0 && p.z < 0.024 && Math.abs(p.x) < 0.012), new Vector3(), new Vector3(0, 0.013, 0.022), 6);
const places = { mainDuct: list(hilum), neck: list([neck])[0], fundus: list([fundus])[0], cysticArtery: list(cysticArtery), sulcus: list(groove.filter((_, i) => i % 6 === 0)), landmarks: Object.fromEntries(Object.entries(landmarks).map(([k, p]) => [k, list([p])[0]])) };
// The places travel in their own file, so tests can read them.
await writeFile('src/anatomy-places.json', `{\n${Object.entries(places).map(([k, v]) => `  "${k}": ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
await new NodeIO().write('public/anatomy.glb', doc);
console.log(((await stat('public/anatomy.glb')).size / 1e6).toFixed(2), 'MB', places);
