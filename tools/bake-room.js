// Builds the operating room, pre-calculates its bounced light for both lighting modes, and writes public/room.glb.
// Usage: node tools/bake-room.js [rays]      Takes one to four minutes and uses all processor cores but two. 48 rays give a quick, grainy preview.
import { readFile, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Ray, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { PatientCart } from '../src/patient-cart.js';
import { dockCart } from '../src/theatre-layout.js';
import { Figure } from './patient-figure.js';
import { LAMPS, LAMP_TARGET, MATERIALS, buildRoom } from './room-build.js';

const RAYS = Number(process.argv[2] ?? 224); // directions per point for bounced light
const BOUNCES = 4;
const LIGHT_POINTS = 56; // sample points on the lamps, per lighting mode
const LAMP_CANDELA = [10, 14]; // the page's two spotlights use the same values
const SCREEN = [[0.05, 0.12, 0.16], [0.3, 0.95, 1.3]]; // average glow of a screen in each mode
export const SCALE = [6, 2]; // brightest stored value per mode

if (isMainThread) await main();
else work(workerData);

async function robotTriangles() {
  await MeshoptSimplifier.ready;
  // The docked robot casts shadows and reflects light, but its own light is worked out live by the page.
  const doc = await new NodeIO().read('public/robot.glb');
  const meshes = new Map(doc.getRoot().listMeshes().map((m) => [m.getName(), m]));
  const cart = new PatientCart(JSON.parse(await readFile('src/robot-joints.json', 'utf8')));
  dockCart(cart);
  const list = [];
  const { Object3D } = await import('three');
  const library = { get: (name) => Object.assign(new Object3D(), { userData: { name } }) };
  cart.attachMeshes(library);
  cart.root.updateMatrixWorld(true);
  cart.root.traverse((o) => {
    if (!o.userData.name) return;
    for (const primitive of meshes.get(o.userData.name).listPrimitives()) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(primitive.getAttribute('POSITION').getArray().slice(), 3));
      // Its shadows do not need the screws: fewer triangles make the bake faster.
      const index = Uint32Array.from(primitive.getIndices().getArray());
      g.setIndex([...MeshoptSimplifier.simplifySloppy(index, g.attributes.position.array, 3, null, 3 * Math.min(index.length / 3, 600), 0.01)[0]]);
      list.push(g.applyMatrix4(o.matrixWorld));
    }
  });
  return mergeGeometries(list);
}

async function main() {
  const started = Date.now();
  const figure = await Figure.load();
  const room = buildRoom(figure);
  const groups = [];
  for (const [name, list] of room.byMaterial) {
    const bare = list.map((g) => {
      const c = g.index ? g : mergeVertices(g.deleteAttribute('uv'), 1e-5);
      const n = new BufferGeometry().setAttribute('position', c.attributes.position).setAttribute('normal', c.attributes.normal);
      return n.setIndex(c.index);
    });
    groups.push({ name, geometry: mergeGeometries(bare), ...describe(name) });
  }
  for (const [i, s] of room.screens.entries()) groups.push({ name: `screen:${s.name}:${i}`, screen: true, geometry: s.geometry, albedo: [0.02, 0.02, 0.02], emit: SCREEN });
  // Eyebrows and lashes are flat cards with see-through parts, so they receive light but do not block it.
  for (const part of figure.parts) groups.push({ ...part, rough: 0.5, metal: 0, own: [1, 1, 1], albedo: [0.55, 0.36, 0.26], emit: [[0, 0, 0], [0, 0, 0]], ghost: part.type === 'image/png' });
  const robot = await robotTriangles();

  // One big triangle soup for tracing. Glass is left out: light passes through it.
  const traced = [...groups.filter((g) => g.name !== 'glass'), { name: 'robot', geometry: robot, albedo: [0.6, 0.6, 0.6], emit: [[0, 0, 0], [0, 0, 0]] }];
  const vertexCount = traced.reduce((n, g) => n + g.geometry.attributes.position.count, 0);
  const indexCount = traced.reduce((n, g) => n + (g.ghost ? 0 : g.geometry.index.count), 0);
  const shared = (Type, n) => new Type(new SharedArrayBuffer(n * Type.BYTES_PER_ELEMENT));
  const data = {
    position: shared(Float32Array, 3 * vertexCount), normal: shared(Float32Array, 3 * vertexCount), index: shared(Uint32Array, indexCount),
    material: shared(Uint8Array, vertexCount), albedo: traced.map((g) => g.albedo), emit: traced.map((g) => g.emit), cloth: traced.map((g) => /^(drape|cap|tape)/.test(g.name)), // cloth shows both sides
   
    lamps: [0, 1].map((mode) => lampPoints(traced, mode)), light: shared(Float32Array, 6 * vertexCount), next: shared(Float32Array, 6 * vertexCount), hidden: shared(Float32Array, 6 * vertexCount), buried: shared(Uint8Array, vertexCount),
  };
  let v = 0;
  let k = 0;
  for (const [m, g] of traced.entries()) {
    g.start = v;
    data.position.set(g.geometry.attributes.position.array, 3 * v);
    if (g.geometry.attributes.normal) data.normal.set(g.geometry.attributes.normal.array, 3 * v);
    else { g.geometry.computeVertexNormals(); data.normal.set(g.geometry.attributes.normal.array, 3 * v); }
    data.material.fill(m, v, v + g.geometry.attributes.position.count);
    if (!g.ghost) for (const i of g.geometry.index.array) data.index[k++] = i + v;
    v += g.geometry.attributes.position.count;
  }
  // Points closer than 3 cm that face the same way share one result. Cloth, floor and walls keep every point.
  const same = new Map();
  const leader = new Uint32Array(vertexCount);
  const unique = [];
  for (const g of traced) {
    const every = ['drape', 'drapeLight', 'capCloth', 'tape', 'patientSkin', 'floor', 'wall', 'wallLow', 'ceiling'].includes(g.name);
    for (let i = g.start; i < g.start + g.geometry.attributes.position.count; i++) {
      const at = (list, scale) => [0, 1, 2].map((j) => Math.round(list[3 * i + j] * scale)).join();
      const key = every ? i : `${at(data.position, g.name === 'robot' ? 12 : 33)}/${at(data.normal, 2)}`; // the robot only reflects light, so it needs less detail
      if (!same.has(key)) { same.set(key, i); unique.push(i); }
      leader[i] = same.get(key);
    }
  }
  data.unique = unique;
  console.log(`${vertexCount} points, ${unique.length} worked out, ${indexCount / 3} triangles`);
  const count = Math.max(1, cpus().length - 2);
  const workers = Array.from({ length: count }, (_, id) => new Worker(new URL(import.meta.url), { argv: process.argv.slice(2), workerData: { ...data, id, count } }));
  const all = (message) => Promise.all(workers.map((w) => new Promise((done, fail) => { w.once('message', done); w.once('error', fail); w.postMessage(message); })));
  await all('trace');
  const spread = (from, to) => { for (let i = 0; i < vertexCount; i++) for (let j = 0; j < 6; j++) to[6 * i + j] = from[6 * leader[i] + j]; };
  spread(data.hidden, data.hidden);
  spread(data.next, data.light);
  const direct = data.light.slice();
  for (let i = 0; i < BOUNCES; i++) { await all('bounce'); spread(data.next, data.light); }
  for (const w of workers) w.terminate();
  for (let i = 0; i < vertexCount; i++) data.buried[i] = data.buried[leader[i]];
  // Tight folds of cloth get no light at all here. Real cloth lets some through, so they also borrow from their neighbours.
  for (const [m, g] of traced.entries()) {
    if (!data.cloth[m]) continue;
    for (let i = g.start; i < g.start + g.geometry.attributes.position.count; i++) if (data.light[6 * i + 1] < 0.06) data.buried[i] = 1;
  }
  for (const g of traced) tidy(g, data, direct);
  await save(traced, groups.find((g) => g.name === 'glass'), data, room.solids);
  console.log(`${((Date.now() - started) / 1000).toFixed(0)} s`);
}

function describe(name) {
  const [color, rough, metal, glow] = MATERIALS[name];
  const albedo = new Color(color).toArray().map((c) => c * (metal > 0.5 ? 0.6 : 1));
  const own = new Color(color).toArray();
  return { rough, metal, own, glow, albedo, emit: [0, 1].map((mode) => own.map((c) => (glow ? c * glow[mode] : 0))) };
}

/** Points buried inside other objects take their light from their neighbours, and bounced light on large flat areas is smoothed. */
function tidy(g, data, direct) {
  const index = g.geometry.index.array;
  const n = g.geometry.attributes.position.count;
  const pass = (value, takes, gives) => {
    const sum = new Float32Array(6 * n);
    const seen = new Uint16Array(n);
    for (let i = 0; i < index.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        const [to, from] = [index[i + a], index[i + ((a + 1) % 3)]];
        for (const [x, y] of [[to, from], [from, to]]) {
          if (!takes(x) || !gives(y)) continue;
          seen[x] += 1;
          for (let j = 0; j < 6; j++) sum[6 * x + j] += value[6 * y + j];
        }
      }
    }
    return { sum, seen };
  };
  const light = data.light.subarray(6 * g.start, 6 * (g.start + n));
  const buried = data.buried.slice(g.start, g.start + n);
  for (let round = 0; round < 16 && buried.includes(1); round++) {
    const { sum, seen } = pass(light, (i) => buried[i], (i) => !buried[i]);
    for (let i = 0; i < n; i++) if (seen[i]) { buried[i] = 0; for (let j = 0; j < 6; j++) light[6 * i + j] = sum[6 * i + j] / seen[i]; }
  }
  if (!['floor', 'wall', 'wallLow', 'ceiling'].includes(g.name)) return;
  const own = direct.subarray(6 * g.start, 6 * (g.start + n));
  let bounced = light.map((v, i) => Math.max(0, v - own[i]));
  for (let round = 0; round < 14; round++) {
    const { sum, seen } = pass(bounced, () => true, () => true);
    bounced = bounced.map((v, i) => (v + sum[i]) / (1 + seen[Math.floor(i / 6)]));
  }
  for (let i = 0; i < light.length; i++) light[i] = own[i] + bounced[i];
}

/** Points spread over the lamps and screens, each with its share of area: x, y, z, nx, ny, nz, r, g, b. */
function lampPoints(groups, mode) {
  const triangles = [];
  let total = 0;
  for (const g of groups) {
    if (!g.screen && !['led', 'can', 'lampFace'].includes(g.name)) continue;
    const { position } = g.geometry.attributes;
    const index = g.geometry.index.array;
    const strength = Math.max(...g.emit[mode]);
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(position, index[i + j]));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      const area = n.length() / 2;
      if (area < 1e-9 || strength === 0) continue;
      total += area * strength;
      triangles.push({ a, b, c, n: n.normalize(), power: area * strength, emit: g.emit[mode], strength });
    }
  }
  const points = [];
  let run = 0;
  let t = 0;
  for (let i = 0; i < LIGHT_POINTS; i++) {
    const want = ((i + 0.5) / LIGHT_POINTS) * total;
    while (run + triangles[t].power < want) run += triangles[t++].power;
    const f = triangles[t];
    let u = (i * 0.754877666) % 1;
    let w = (i * 0.569840291) % 1;
    if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const p = f.a.clone().addScaledVector(f.b.clone().sub(f.a), u).addScaledVector(f.c.clone().sub(f.a), w);
    points.push([...p.toArray(), ...f.n.toArray(), ...f.emit.map((e) => (e / f.strength) * (total / LIGHT_POINTS))]);
  }
  return points;
}

function work(d) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(d.position, 3));
  geometry.setIndex(new BufferAttribute(d.index.slice(), 1)); // the tree reorders its own copy
  const tree = new MeshBVH(geometry, { maxLeafSize: 6, maxDepth: 64 });
  const order = geometry.index.array;
  const mine = [];
  for (let i = d.id; i < d.unique.length; i += d.count) mine.push(d.unique[i]);
  const hits = new Int32Array(mine.length * RAYS).fill(-1);
  const directions = Array.from({ length: RAYS }, (_, i) => { // even spread, denser towards the normal
    const r = Math.sqrt((i + 0.5) / RAYS);
    const a = i * 2.399963;
    return new Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r));
  });
  const spots = LAMPS.map((l) => ({ at: new Vector3(...l.head).add(new Vector3(0, -0.06, 0)), to: new Vector3(...LAMP_TARGET).sub(new Vector3(...l.head)).normalize() }));
  const ray = new Ray();
  const normal = new Vector3();
  const origin = new Vector3();
  const tangent = new Vector3();
  const bitangent = new Vector3();
  const way = new Vector3();
  const clear = (target) => { // nothing between origin and target
    way.copy(target).sub(origin);
    const distance = way.length();
    ray.set(origin, way.divideScalar(distance));
    const hit = tree.raycastFirst(ray, DoubleSide, 0, distance - 0.012);
    return hit ? 0 : distance;
  };
  const target = new Vector3();

  function trace() {
    for (const [k, v] of mine.entries()) {
      normal.fromArray(d.normal, 3 * v).normalize();
      origin.fromArray(d.position, 3 * v).addScaledVector(normal, 0.003);
      for (let mode = 0; mode < 2; mode++) {
        for (const [x, y, z, nx, ny, nz, r, g, b] of d.lamps[mode]) {
          target.set(x, y, z);
          way.copy(target).sub(origin);
          const facing = way.dot(normal);
          const back = -(way.x * nx + way.y * ny + way.z * nz);
          if (facing <= 0 || back <= 0) continue;
          const distance = clear(target);
          if (!distance) continue;
          const share = (facing * back) / (distance ** 4 + 0.02) / Math.PI;
          d.next[6 * v + 3 * mode] += r * share;
          d.next[6 * v + 3 * mode + 1] += g * share;
          d.next[6 * v + 3 * mode + 2] += b * share;
        }
      }
      for (const { at, to } of spots) { // the live spotlights: only their bounce is stored
        way.copy(at).sub(origin);
        const angle = -way.dot(to) / way.length();
        const facing = way.dot(normal) / way.length();
        if (angle < 0.95 || facing <= 0) continue;
        const distance = clear(at);
        if (!distance) continue;
        const cone = Math.min(1, (angle - 0.95) / 0.035);
        for (let mode = 0; mode < 2; mode++) for (let c = 0; c < 3; c++) d.hidden[6 * v + 3 * mode + c] += (LAMP_CANDELA[mode] * cone * facing) / distance ** 2 / Math.PI;
      }
      tangent.set(Math.abs(normal.y) < 0.9 ? 0 : 1, Math.abs(normal.y) < 0.9 ? 1 : 0, 0).cross(normal).normalize();
      bitangent.crossVectors(normal, tangent);
      let inside = 0;
      for (const [i, s] of directions.entries()) {
        way.set(0, 0, 0).addScaledVector(tangent, s.x).addScaledVector(bitangent, s.y).addScaledVector(normal, s.z);
        ray.set(origin, way);
        const hit = tree.raycastFirst(ray, DoubleSide);
        if (!hit) continue;
        if (hit.face.normal.dot(way) < 0 || d.cloth[d.material[order[3 * hit.faceIndex]]]) hits[k * RAYS + i] = hit.faceIndex;
        else inside += 1;
      }
      d.buried[v] = inside > RAYS * 0.3 ? 1 : 0; // it mostly sees the back of surfaces
    }
  }

  const direct = new Float32Array(6 * mine.length);
  function bounce() {
    for (const [k, v] of mine.entries()) {
      const sum = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < RAYS; i++) {
        const face = hits[k * RAYS + i];
        if (face < 0) continue;
        const [a, b, c] = [order[3 * face], order[3 * face + 1], order[3 * face + 2]];
        const m = d.material[a];
        const sampled = d.sampled[m];
        for (let j = 0; j < 6; j++) {
          const arriving = (d.light[6 * a + j] + d.light[6 * b + j] + d.light[6 * c + j] + d.hidden[6 * a + j] + d.hidden[6 * b + j] + d.hidden[6 * c + j]) / 3;
          sum[j] += d.albedo[m][j % 3] * arriving + (sampled ? 0 : d.emit[m][j > 2 ? 1 : 0][j % 3]);
        }
      }
      for (let j = 0; j < 6; j++) d.next[6 * v + j] = direct[6 * k + j] + sum[j] / RAYS;
    }
  }
  // Lamps already counted through their sample points must not be counted again when a ray meets them.
  d.sampled = d.emit.map((e) => { const s = e[0][0] > 1 || (e[0][0] === SCREEN[0][0] && e[1][0] === SCREEN[1][0]); return s; });
  parentPort.on('message', (message) => {
    if (message === 'trace') {
      trace();
      for (const [k, v] of mine.entries()) for (let j = 0; j < 6; j++) direct[6 * k + j] = d.next[6 * v + j];
    } else bounce();
    parentPort.postMessage('done');
  });
}

async function save(groups, glass, data, solids) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  scene.setExtras({ solids });
  const accessor = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
  let triangles = 0;
  for (const g of [...groups, glass]) {
    if (g.name === 'robot') continue;
    const n = g.geometry.attributes.position.count;
    const primitive = doc.createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(g.geometry.attributes.position.array)))
      .setIndices(accessor('SCALAR', n < 65536 ? Uint16Array.from(g.geometry.index.array) : Uint32Array.from(g.geometry.index.array)));
    if (g.screen || g.image) primitive.setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(g.geometry.attributes.uv.array)));
    const normals = new Int8Array(4 * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) normals[4 * i + j] = Math.round(127 * g.geometry.attributes.normal.array[3 * i + j]);
    primitive.setAttribute('_N', accessor('VEC4', normals, true));
    if (!g.screen && g !== glass) {
      for (const mode of [0, 1]) {
        const baked = new Uint8Array(4 * n);
        for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) baked[4 * i + j] = Math.min(255, Math.round(255 * Math.sqrt(data.light[6 * (g.start + i) + 3 * mode + j] / SCALE[mode])));
        primitive.setAttribute(`_BAKE${mode}`, accessor('VEC4', baked, true));
      }
    }
    if (!g.screen) {
      const material = doc.createMaterial(g.name).setBaseColorFactor([...g.own, 1]).setRoughnessFactor(g.rough).setMetallicFactor(g.metal);
      if (g.glow) material.setExtras({ glow: g.glow });
      if (g.image) material.setBaseColorTexture(doc.createTexture(g.name).setImage(g.image).setMimeType(g.type));
      if (g.ghost) material.setAlphaMode('BLEND').setDoubleSided(true);
      primitive.setMaterial(material);
    }
    scene.addChild(doc.createNode(g.name).setMesh(doc.createMesh(g.name).addPrimitive(primitive)));
    triangles += g.geometry.index.count / 3;
  }
  const glb = await new NodeIO().writeBinary(doc);
  await writeFile('public/room.glb', glb);
  const mean = (mode, name) => { const g = groups.find((x) => x.name === name); const n = g.geometry.attributes.position.count; let s = 0; for (let i = 0; i < n; i++) s += data.light[6 * (g.start + i) + 3 * mode + 1]; return (s / n).toFixed(3); };
  for (const name of ['floor', 'wall', 'ceiling', 'drape']) console.log(name, 'bright', mean(0, name), 'dimmed', mean(1, name));
  console.log(`public/room.glb: ${triangles} triangles, ${(glb.length / 1e6).toFixed(1)} MB`);
}
