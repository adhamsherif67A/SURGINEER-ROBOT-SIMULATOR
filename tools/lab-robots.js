// Packs the shapes that tools/lab-robots.py wrote into public/lab/<robot>.glb, one node for each link.
// Usage: node tools/lab-robots.js <work folder>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX_TRIANGLES = 90000; // per robot, shared out by size on the original
const MAX_ERROR = 0.0015; // allowed change of shape, as a share of the part's size
const FINER = { yumi_body: 4 }; // its thin cooling slots fold up when they get a normal share
const CREASE = 32 * Math.PI / 180;
const CREDIT = {
  panda: 'Franka Emika Panda, from MuJoCo Menagerie and franka_ros. Apache License 2.0. Simplified for this project.',
  ur3e: 'UR3e: Universal Robots A/S, BSD-3-Clause. Robotiq 2F-85: ROS-Industrial and MuJoCo Menagerie, BSD-2-Clause. Simplified for this project.',
  yumi: 'ABB YuMi, copyright 2016 Robert Krug and Todor Stoyanov, Orebro University, BSD-2-Clause. Simplified for this project.',
};
// Metal parts by name. All other parts are painted or moulded covers.
const METAL = /driver|follower|wrist_3|finger/;

const work = process.argv[2];
const listing = JSON.parse(await readFile(path.join(work, 'shapes.json'), 'utf8'));
await MeshoptSimplifier.ready;
await mkdir('public/lab', { recursive: true });
for (const [robot, shapes] of Object.entries(listing)) {
  const doc = new Document();
  doc.getRoot().getAsset().copyright = CREDIT[robot];
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const materials = new Map();
  const nodes = new Map();
  const soups = await Promise.all(shapes.map(async ({ file }) => { const b = await readFile(path.join(work, file)); return new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice(); }));
  const all = soups.reduce((n, s) => n + s.length / 9, 0);
  let total = 0;
  shapes.forEach(({ link, colour }, k) => {
    const welded = mergeVertices(new BufferGeometry().setAttribute('position', new BufferAttribute(soups[k], 3)), 1e-6);
    const target = 3 * Math.max(60, Math.round(Math.min(1, (FINER[link] ?? 1) * MAX_TRIANGLES / all) * soups[k].length / 9));
    const [kept] = MeshoptSimplifier.simplify(Uint32Array.from(welded.index.array), welded.attributes.position.array, 3, Math.min(target, welded.index.count), MAX_ERROR);
    welded.setIndex(new BufferAttribute(kept, 1));
    const { index, attributes: { position, normal } } = mergeVertices(toCreasedNormals(welded, CREASE), 1e-6);
    const kind = METAL.test(link) && Math.max(...colour) > 0.2 ? 'metal' : 'plastic';
    const key = `${kind} ${colour}`;
    if (!materials.has(key)) materials.set(key, doc.createMaterial(kind).setBaseColorFactor([...new Color().setRGB(...colour, 'srgb').toArray(), 1]).setMetallicFactor(kind === 'metal' ? 0.85 : 0).setRoughnessFactor(kind === 'metal' ? 0.36 : 0.42));
    if (!nodes.has(link)) { const mesh = doc.createMesh(link); nodes.set(link, mesh); scene.addChild(doc.createNode(link).setMesh(mesh)); }
    nodes.get(link).addPrimitive(doc.createPrimitive().setMaterial(materials.get(key))
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(position.array))).setAttribute('NORMAL', accessor('VEC3', new Float32Array(normal.array)))
      .setIndices(accessor('SCALAR', position.count < 65536 ? Uint16Array.from(index.array) : Uint32Array.from(index.array))));
    total += index.count / 3;
  });
  const glb = await new NodeIO().writeBinary(doc);
  await writeFile(`public/lab/${robot}.glb`, glb);
  console.log(`${robot}: ${Math.round(all)} triangles became ${total}, ${(glb.length / 1e6).toFixed(2)} MB`);
}
