// Reads the patient made by tools/patient.py and answers questions about his surface.
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export class Figure {
  static async load(path = 'tools/patient.glb') {
    const doc = await new NodeIO().readBinary(await readFile(path));
    const parts = doc.getRoot().listMeshes().map((mesh) => {
      const [primitive] = mesh.listPrimitives();
      const read = (name, size) => new BufferAttribute(primitive.getAttribute(name).getArray().slice(), size);
      const geometry = new BufferGeometry().setAttribute('position', read('POSITION', 3)).setAttribute('normal', read('NORMAL', 3)).setAttribute('uv', read('TEXCOORD_0', 2));
      geometry.setIndex(new BufferAttribute(primitive.getIndices().getArray().slice(), 1));
      const texture = primitive.getMaterial().getBaseColorTexture();
      return { name: mesh.getName(), geometry, image: texture.getImage(), type: texture.getMimeType() };
    });
    return new Figure(parts);
  }

  constructor(parts) {
    this.parts = parts;
    this.skin = parts.find((p) => p.name === 'patientSkin').geometry;
    this.points = [];
    const { position } = this.skin.attributes;
    for (let i = 0; i < position.count; i++) this.points.push(new Vector3().fromBufferAttribute(position, i));
    this.crown = Math.max(...this.points.map((v) => v.z));
    const { uv } = this.skin.attributes; // the lips are found by their place in the skin picture
    const off = (i) => Math.hypot(uv.getX(i) - 0.908, uv.getY(i) - 0.515);
    this.lips = this.points[this.points.reduce((best, v, i) => (off(i) < off(best) ? i : best), 0)];
    this.tree = new MeshBVH(this.skin.clone(), { maxDepth: 64 });
  }

  /** Farthest skin from a point in a direction, or null. */
  reach(from, way) {
    const hits = this.tree.raycast(new Ray(from.clone(), way.clone().normalize()), DoubleSide);
    return hits.length ? Math.max(...hits.map((h) => h.distance)) : null;
  }

  /** Height of the skin at (x, z), seen from above, or null beside the body. */
  top(x, z) {
    const hit = this.tree.raycastFirst(new Ray(new Vector3(x, 3, z), new Vector3(0, -1, 0)), DoubleSide);
    return hit ? hit.point.y : null;
  }

  /** Middle and half size of the body points that pass a test. */
  slice(test) {
    const chosen = this.points.filter(test);
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = low.clone().negate();
    for (const p of chosen) { low.min(p); high.max(p); }
    return { low, high, middle: low.clone().add(high).multiplyScalar(0.5) };
  }

  /** Height of a cloth lying on the body: it falls away gently from the high points. Returns a function of (x, z). */
  cloth(x0, x1, z0, z1, floor) {
    const cell = 0.02;
    const [w, d] = [Math.round((x1 - x0) / cell) + 1, Math.round((z1 - z0) / cell) + 1];
    const body = Float32Array.from({ length: w * d }, (_, i) => Math.max(floor, this.top(x0 + (i % w) * cell, z0 + Math.floor(i / w) * cell) ?? floor));
    // Pulled tight between high points, a cloth falls away from each one at a limited slope.
    const slope = 1.3 * cell;
    const near = 22;
    let cloth = body.map((_, i) => {
      const [x, z] = [i % w, Math.floor(i / w)];
      let y = floor;
      for (let b = Math.max(0, z - near); b <= Math.min(d - 1, z + near); b++) for (let a = Math.max(0, x - near); a <= Math.min(w - 1, x + near); a++) y = Math.max(y, body[b * w + a] - slope * Math.hypot(a - x, b - z));
      return y;
    });
    for (let round = 0; round < 6; round++) {
      cloth = cloth.map((_, i) => {
        const [x, z] = [i % w, Math.floor(i / w)];
        const at = (a, b) => cloth[Math.min(d - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))];
        return Math.max(body[i], (2 * at(x, z) + at(x - 1, z) + at(x + 1, z) + at(x, z - 1) + at(x, z + 1)) / 6);
      });
    }
    return (x, z) => {
      const u = Math.min(w - 1.001, Math.max(0, (x - x0) / cell));
      const v = Math.min(d - 1.001, Math.max(0, (z - z0) / cell));
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [u - i, v - j];
      const at = (p, q) => cloth[q * w + p];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  }
}
