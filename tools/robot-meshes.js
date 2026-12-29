// Packs the meshes named in src/robot-joints.json into public/robot.glb.
// Usage: node tools/robot-meshes.js <path to a clone of jhu-dvrk/dvrk_model, with its LFS files>
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX_TRIANGLES = 12000; // per part
const MAX_ERROR = 0.002; // allowed change of shape, as a share of the part's size
const CREASE = 35 * Math.PI / 180;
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

await MeshoptSimplifier.ready;
const doc = new Document();
doc.getRoot().getAsset().copyright = 'dVRK models, copyright Johns Hopkins University, MIT License. Simplified for this project.';
const buffer = doc.createBuffer();
const scene = doc.createScene();
const visuals = new Map(Object.values(arms).flat().flatMap((j) => j.visuals).filter((v) => v.mesh).map((v) => [v.mesh, v]));
let total = 0;
for (const [file, visual] of visuals) {
  const parts = await readParts(file);
  const all = parts.reduce((sum, p) => sum + p.positions.length / 9, 0);
  const mesh = doc.createMesh(file);
  let after = 0;
  for (const { color, positions } of parts) {
    const share = Math.ceil(MAX_TRIANGLES * (positions.length / 9) / all);
    const { geometry } = simplify(positions, share);
    // The robot description's colour wins over the mesh file's, as it does in the original viewer.
    const rgb = visual.color ? new Color().setRGB(...visual.color.slice(0, 3), 'srgb').toArray() : color ?? [0.6, 0.6, 0.6];
    const metal = file.includes('wrist') || file.includes('tip') ? 0.8 : 0;
    const material = doc.createMaterial().setBaseColorFactor([...rgb, 1]).setMetallicFactor(metal).setRoughnessFactor(0.4);
    const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const count = geometry.attributes.position.count;
    mesh.addPrimitive(doc.createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', accessor('VEC3', geometry.attributes.position.array))
      .setAttribute('NORMAL', accessor('VEC3', geometry.attributes.normal.array))
      .setIndices(accessor('SCALAR', count < 65536 ? Uint16Array.from(geometry.index.array) : Uint32Array.from(geometry.index.array))));
    after += geometry.index.count / 3;
  }
  scene.addChild(doc.createNode(file).setMesh(mesh));
  total += after;
  console.log(`${file}: ${all} to ${after} triangles`);
}
const glb = await new NodeIO().writeBinary(doc);
await mkdir('public', { recursive: true });
await writeFile('public/robot.glb', glb);
console.log(`public/robot.glb: ${total} triangles, ${(glb.length / 1e6).toFixed(2)} MB`);
