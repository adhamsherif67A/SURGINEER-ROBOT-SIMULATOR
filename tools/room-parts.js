// Small modelling helpers. Everything built here is collected per material, so the room draws in few calls.
import {
  BoxGeometry, BufferAttribute, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Object3D,
  PlaneGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const PIECE = 0.28; // long faces are split at about this length, because light is stored at the corners of triangles

/** A box with rounded edges and enough points on its faces to show soft light. */
function softBox(w, h, d, r) {
  const size = [w, h, d];
  const edge = r > 0.03 ? 2 : r > 0 ? 1 : 0; // segments across each rounded edge
  const inner = size.map((s) => Math.ceil(s / PIECE));
  const g = new BoxGeometry(w, h, d, ...inner.map((n) => n + 2 * edge));
  const { position, normal } = g.attributes;
  const p = [0, 0, 0];
  for (let i = 0; edge && i < position.count; i++) {
    const out = [0, 1, 2].map((a) => {
      const n = inner[a] + 2 * edge;
      const k = Math.round((position.getComponent(i, a) / size[a] + 0.5) * n);
      const along = k < edge ? (r * k) / edge : k > n - edge ? size[a] - (r * (n - k)) / edge : r + ((size[a] - 2 * r) * (k - edge)) / inner[a];
      p[a] = along - size[a] / 2;
      const flat = Math.max(-size[a] / 2 + r, Math.min(size[a] / 2 - r, p[a]));
      const over = p[a] - flat;
      p[a] = flat;
      return over;
    });
    const length = Math.hypot(...out);
    position.setXYZ(i, ...p.map((v, a) => v + (out[a] / length) * r));
    normal.setXYZ(i, ...out.map((v) => v / length));
  }
  return g;
}

export class Parts {
  constructor() {
    this.byMaterial = new Map();
    this.screens = [];
    this.solids = []; // rectangles on the floor that block walking: x, z, half width, half depth, turn
    this.stack = [new Object3D()];
  }

  /** Runs fn with everything it adds placed at (x, y, z) and turned. Nests. */
  at(x, y, z, turn, fn, tilt = 0, roll = 0) {
    const frame = new Object3D();
    frame.position.set(x, y, z);
    frame.rotation.set(tilt, turn, roll, 'YXZ');
    this.stack.at(-1).add(frame);
    this.stack.push(frame);
    fn();
    this.stack.pop();
    return this;
  }

  /** Like at, on the floor, and it blocks walking. */
  item(x, z, turn, width, depth, fn) {
    this.solids.push([x, z, width / 2, depth / 2, turn].map((v) => +v.toFixed(3)));
    return this.at(x, 0, z, turn, fn);
  }

  get matrix() {
    const top = this.stack.at(-1);
    top.updateWorldMatrix(true, false);
    return top.matrixWorld;
  }

  add(material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const local = new Object3D();
    local.position.set(x, y, z);
    local.rotation.set(rx, ry, rz);
    local.updateMatrix();
    geometry.applyMatrix4(local.matrix).applyMatrix4(this.matrix);
    if (!this.byMaterial.has(material)) this.byMaterial.set(material, []);
    this.byMaterial.get(material).push(geometry);
  }

  box(m, w, h, d, x = 0, y = 0, z = 0, r = 0.008, rx = 0, ry = 0, rz = 0) {
    const small = Math.min(w, h, d);
    this.add(m, softBox(w, h, d, small < 0.025 ? 0 : Math.min(r, small * 0.45)), x, y, z, rx, ry, rz);
  }

  cyl(m, r, h, x = 0, y = 0, z = 0, rx = 0, rz = 0, r2 = r, sides = 0) {
    this.add(m, new CylinderGeometry(r2, r, h, sides || (r > 0.12 ? 40 : r > 0.03 ? 20 : 10), Math.ceil(h / PIECE)), x, y, z, rx, 0, rz);
  }

  ball(m, r, x, y, z, sy = 1, sz = 1) { this.add(m, new SphereGeometry(r, 20, 14).scale(1, sy, sz), x, y, z); }

  ring(m, r, t, x, y, z, rx = 0, ry = 0) { this.add(m, new TorusGeometry(r, t, 8, 28), x, y, z, rx, ry); }

  /** A small rib around local z, for hoses with many of them. */
  hoop(m, r, t) { this.add(m, new TorusGeometry(r, t, 4, 10)); }

  /** Spins an outline [[radius, y], ...] about the y axis. The order of the points does not matter. */
  lathe(m, profile, x = 0, y = 0, z = 0, rx = 0) {
    const area = profile.reduce((sum, [r, h], i) => { const [r2, h2] = profile[(i + 1) % profile.length]; return sum + r * h2 - r2 * h; }, 0);
    if (area < 0) profile = [...profile].reverse(); // the outside must face out
    this.add(m, new LatheGeometry(profile.map((p) => new Vector2(...p)), 36), x, y, z, rx);
  }

  tube(m, points, r) {
    this.add(m, new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), points.length * 7, r, r > 0.012 ? 10 : 6));
  }

  /** Extrudes a smoothed side outline [[z, y], ...] to the given width, centred on x. */
  side(m, outline, width, x = 0, bevel = 0.015) {
    const curve = new CatmullRomCurve3(outline.map(([z, y]) => new Vector3(z, y, 0)), true);
    const shape = new Shape(curve.getPoints(60).slice(0, -1).map((p) => new Vector2(p.x, p.y)));
    const g = new ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, steps: 4 });
    g.translate(0, 0, -width / 2 + bevel).rotateY(-Math.PI / 2); // outline x becomes z
    this.add(m, toCreasedNormals(g, 0.7), x, 0, 0);
  }

  caster(x, z, r = 0.05) {
    this.cyl('rubber', r, 0.024, x, r, z, 0, Math.PI / 2);
    this.cyl('steel', r * 0.55, 0.028, x, r, z, 0, Math.PI / 2);
    this.box('greyPlastic', 0.036, r * 0.9, r * 1.5, x, r * 1.75, z);
  }

  casters(w, d, r) { for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) this.caster(x, z, r); }

  /** A flat picture surface facing +z. The page draws its content by name. */
  screen(name, w, h, x, y, z, frame = 0.012, frameMaterial = 'blackGloss') {
    if (frame) this.box(frameMaterial, w + 2 * frame, h + 2 * frame, 0.035, x, y, z - 0.019, 0.01);
    const g = new PlaneGeometry(w, h).translate(x, y, z).applyMatrix4(this.matrix);
    this.screens.push({ name, geometry: g, width: w, height: h });
  }

  /** A grid surface: fn(u, v) gives [x, y, z] for u and v from 0 to 1. material may depend on (u, v); null leaves a hole. */
  sheet(material, columns, rows, fn) {
    const points = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) points.push(fn(i / columns, j / rows));
    const cells = new Map();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const m = typeof material === 'string' ? material : material((i + 0.5) / columns, (j + 0.5) / rows);
        if (!m) continue; // a hole
        if (!cells.has(m)) cells.set(m, []);
        const a = j * (columns + 1) + i;
        cells.get(m).push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
      }
    }
    // Normals come from the whole sheet, so a change of material leaves no crease.
    const whole = new PlaneGeometry(1, 1, columns, rows);
    whole.setAttribute('position', new BufferAttribute(new Float32Array(points.flat()), 3));
    whole.setIndex([...cells.values()].flat());
    whole.computeVertexNormals();
    for (const [m, index] of cells) this.add(m, whole.clone().setIndex(index));
  }
}
