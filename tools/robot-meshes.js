// Packs the meshes named in src/robot-joints.json into public/robot.glb.
// Usage: node tools/robot-meshes.js <path to a clone of jhu-dvrk/dvrk_model, with its LFS files> [rays]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix3, Object3D, Ray, Vector3 } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { PatientCart } from '../src/patient-cart.js';
import { dockCart } from '../src/theatre-layout.js';
import { COVERS, FINISH, finish } from './robot-covers.js';

const MAX_TRIANGLES = 12000; // per part
const MAX_ERROR = 0.002; // allowed change of shape, as a share of the part's size
const CREASE = 35 * Math.PI / 180;
const RAYS = Number(process.argv[3] ?? 32); // per point, for the shading of gaps. 6 gives a quick, grainy preview.
const meshes = path.join(process.argv[2], 'meshes');
const arms = JSON.parse(await readFile('src/robot-joints.json', 'utf8'));

/** Reads a mesh file into one position list per colour. Colours are linear RGB, or null when the file has none. */
async function readParts(file) {
  const data = await readFile(path.join(meshes, file));
  if (/^version https:\/\/git-lfs/.test(data.subarray(0, 40))) throw new Error(`${file} is only an LFS pointer. Run git lfs pull.`);
  if (file.endsWith('.stl')) {
    const geometry = new STLLoader().parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    return [{ color: null, positions: geometry.attributes.position.array }];
  }
  const colors = {};
  let name;
  for (const line of (await readFile(path.join(meshes, file.replace(/obj$/, 'mtl')), 'utf8')).split('\n')) {
    if (line.startsWith('newmtl ')) name = line.slice(7).trim();
    if (line.startsWith('Kd ')) colors[name] = line.slice(3).trim().split(/\s+/).map(Number);
  }
  const parts = new Map();
  new OBJLoader().parse(data.toString()).traverse((object) => {
    if (!object.isMesh) return;
    const materials = [object.material].flat();
    const positions = object.geometry.attributes.position.array;
    const groups = object.geometry.groups.length ? object.geometry.groups : [{ start: 0, count: positions.length / 3, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const color = colors[materials[materialIndex].name] ?? null;
      const key = String(color);
      if (!parts.has(key)) parts.set(key, { color, chunks: [] });
      parts.get(key).chunks.push(positions.subarray(3 * start, 3 * (start + count)));
    }
  });
  return [...parts.values()].map(({ color, chunks }) => ({ color, positions: Float32Array.from(chunks.flatMap((c) => [...c])) }));
}

function simplify(positions, maxTriangles) {
  const welded = mergeVertices(new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3)), 1e-6);
  const index = Uint32Array.from(welded.index.array);
  const target = Math.min(index.length, 3 * maxTriangles);
  const [kept] = MeshoptSimplifier.simplify(index, welded.attributes.position.array, 3, target, MAX_ERROR);
  welded.setIndex(new BufferAttribute(kept, 1));
  return { before: index.length / 3, geometry: mergeVertices(toCreasedNormals(welded, CREASE), 1e-6) };
}

/** Shares one material between all finishes that shine alike. The colour goes into the points. */
function groupFinishes(pieces) {
  const groups = new Map();
  for (const { finish: name, geometry } of pieces) {
    const [hex, , metal, glow = 0] = FINISH[name];
    const key = glow ? name : metal > 0.5 ? 'metal' : 'plastic';
    const count = geometry.attributes.position.count;
    const rgb = new Color(hex).toArray();
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(3 * count).map((_, i) => rgb[i % 3]), 3));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(geometry);
  }
  return [...groups].map(([key, list]) => ({ key, geometry: mergeGeometries(list) }));
}

await MeshoptSimplifier.ready;
const visuals = new Map(Object.values(arms).flat().flatMap((j) => j.visuals).filter((v) => v.mesh).map((v) => [v.mesh, v]));
const shapes = new Map(); // mesh name -> list of { geometry, colour or finish key }
for (const [file, visual] of visuals) {
  const parts = await readParts(file);
  if (COVERS[path.basename(file)]) { shapes.set(file, groupFinishes(finish(path.basename(file), parts[0].positions))); continue; }
  const all = parts.reduce((sum, p) => sum + p.positions.length / 9, 0);
  shapes.set(file, parts.map(({ color, positions }) => ({
    geometry: simplify(positions, Math.ceil(MAX_TRIANGLES * (positions.length / 9) / all)).geometry,
    // The robot description's colour wins over the mesh file's, as it does in the original viewer.
    // The shafts are near black in photos of the real instruments.
    rgb: file.includes('/roll/') ? [0.03, 0.031, 0.034] : visual.color ? new Color().setRGB(...visual.color.slice(0, 3), 'srgb').toArray() : color ?? [0.6, 0.6, 0.6],
    metal: file.includes('wrist') || file.includes('tip') ? 0.8 : 0,
  })));
}

/** Darkens the points of the covers that little light can reach, with the robot docked as in the room. */
function shadeGaps() {
  const REACH = 0.16; // metres: only close things darken
  const cart = new PatientCart(arms);
  dockCart(cart);
  cart.attachMeshes({ get: (name) => Object.assign(new Object3D(), { userData: { name } }) });
  cart.root.updateMatrixWorld(true);
  const placed = [];
  cart.root.traverse((o) => { if (o.userData.name) placed.push(o); });
  const moves = (name) => !COVERS[path.basename(name)] || name.includes('insertion'); // what slides along the arm must not leave its shadow on it
  const soup = (list) => mergeGeometries(list.flatMap((o) => shapes.get(o.userData.name).map(({ geometry }) => new BufferGeometry()
    .setAttribute('position', geometry.attributes.position.clone()).setIndex(geometry.index.clone()).applyMatrix4(o.matrixWorld))));
  const still = new MeshBVH(soup(placed.filter((o) => !moves(o.userData.name))));
  const directions = Array.from({ length: RAYS }, (_, i) => { const r = Math.sqrt((i + 0.5) / RAYS); return new Vector3(r * Math.cos(i * 2.399963), r * Math.sin(i * 2.399963), Math.sqrt(1 - r * r)); });
  const done = new Set();
  const [ray, at, n, x, y] = [new Ray(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (const o of placed) {
    const { name } = o.userData;
    if (done.has(name) || !COVERS[path.basename(name)]) continue;
    done.add(name);
    const tree = moves(name) ? new MeshBVH(soup([o])) : still;
    const turn = new Matrix3().getNormalMatrix(o.matrixWorld);
    for (const { geometry: { attributes: { position, normal, color } } } of shapes.get(name)) {
      for (let i = 0; i < position.count; i++) {
        n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
        at.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).addScaledVector(n, 0.0015);
        x.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
        y.crossVectors(n, x);
        let open = 0;
        for (const d of directions) {
          ray.origin.copy(at);
          ray.direction.set(0, 0, 0).addScaledVector(x, d.x).addScaledVector(y, d.y).addScaledVector(n, d.z);
          const hit = tree.raycastFirst(ray, DoubleSide, 0, REACH);
          open += hit ? hit.distance / REACH : 1;
        }
        const light = 0.3 + 0.7 * (open / directions.length);
        color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
      }
    }
  }
}
shadeGaps();

const doc = new Document();
doc.getRoot().getAsset().copyright = 'dVRK models, copyright Johns Hopkins University, MIT License. Simplified for this project. Surface details added by this project.';
const buffer = doc.createBuffer();
const scene = doc.createScene();
const accessor = (type, array, normalized = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer);
const shared = {
  plastic: doc.createMaterial('plastic').setRoughnessFactor(0.46).setMetallicFactor(0),
  metal: doc.createMaterial('metal').setRoughnessFactor(0.3).setMetallicFactor(1),
};
const materialOf = ({ key, rgb, metal }) => {
  if (!key) return doc.createMaterial().setBaseColorFactor([...rgb, 1]).setMetallicFactor(metal).setRoughnessFactor(metal ? 0.3 : 0.4);
  if (!shared[key]) {
    const [hex, rough, , glow] = FINISH[key];
    const bright = new Color(hex).toArray();
    shared[key] = doc.createMaterial(key).setRoughnessFactor(rough).setMetallicFactor(0).setEmissiveFactor(bright.map((c) => Math.min(1, c * glow)));
  }
  return shared[key];
};
let total = 0;
for (const [file, parts] of shapes) {
  const mesh = doc.createMesh(file);
  let after = 0;
  for (const part of parts) {
    const { position, normal, color } = part.geometry.attributes;
    const index = part.geometry.index.array;
    const primitive = doc.createPrimitive()
      .setMaterial(materialOf(part))
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(position.array)))
      .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normal.array)))
      .setIndices(accessor('SCALAR', position.count < 65536 ? Uint16Array.from(index) : Uint32Array.from(index)));
    if (color) {
      const rgba = new Uint8Array(4 * position.count).fill(255);
      for (let i = 0; i < position.count; i++) for (let j = 0; j < 3; j++) rgba[4 * i + j] = Math.round(255 * color.array[3 * i + j]);
      primitive.setAttribute('COLOR_0', accessor('VEC4', rgba, true));
    }
    mesh.addPrimitive(primitive);
    after += index.length / 3;
  }
  scene.addChild(doc.createNode(file).setMesh(mesh));
  total += after;
  console.log(`${file}: ${after} triangles, ${parts.length} materials`);
}
const glb = await new NodeIO().writeBinary(doc);
await mkdir('public', { recursive: true });
await writeFile('public/robot.glb', glb);
console.log(`public/robot.glb: ${total} triangles, ${(glb.length / 1e6).toFixed(2)} MB`);
