import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, Line3, LineCurve3, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Quaternion, Raycaster, SphereGeometry, Sprite, SpriteMaterial, TubeGeometry, Vector3,
} from 'three';
import { loadShapes } from './load-shapes.js';
import { deinterleaveGeometry } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import places from './anatomy-places.json' with { type: 'json' };
import { INSIDE, makePool } from './field-view.js';
import { Organs } from './organs.js';
import { HELPER, ORGANS } from './theatre-layout.js';
import { wet } from './tissue-look.js';

const vec = (a) => new Vector3(...a);
const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0.05, 0.75, -0.66).normalize(); // out of the triangle, towards the endoscope
const SUNK = new Vector3(-0.012, -0.013, -0.014); // with his head and right side up, the stomach and duodenum sink away from the liver. How far is ours
const DUODENUM = new Vector3(0.00624, -0.00294, -0.03606); // the middle of the part the endoscope sees. The place in anatomy-places.json lies behind the stomach

const TISSUE = {
  liver: wet('#5e2018', '#4a140f', { spots: 420, grain: 0.00005, roughness: 0.5, wetness: 0.55 }),
  gallbladder: wet('#6d7a62', '#8a8762', { spots: 130, grain: 0.00006, waves: 0.0005, roughness: 0.42, veins: 0.32, vessels: 2.2, wetness: 0.5 }),
  ligament: wet('#dcb263', '#cc9055', { spots: 230, grain: 0.00006, lumps: [0.0007, 210], swell: 0.0012, veins: 0.4 }),
  duodenum: wet('#b0604f', '#9a4a40', { spots: 190, grain: 0.00006, waves: 0.0007, veins: 0.5 }),
  stomach: wet('#b56a58', '#9f5347', { spots: 150, grain: 0.00006, waves: 0.0009, veins: 0.5 }),
};
const FAT = wet('#e2bd6a', '#d3a052', { spots: 300, grain: 0.00005, lumps: [0.0006, 330], swell: 0.0011, veins: 0.5, side: DoubleSide, ragged: true });
const DUCT = wet('#8f9a5a', '#a5a468', { spots: 200, grain: 0.00003, veins: 0.4 });
const ARTERY = wet('#a8322a', '#bc4a3c', { spots: 200, grain: 0.00003 });
const NODE = wet('#a0584c', '#b8705c', { spots: 300, grain: 0.00004 });

/** A string of soft points drawn as a tube. */
class Tube {
  constructor(count, radius, material) {
    this.shape = [4 * (count - 1), 10];
    this.radius = radius;
    this.mesh = new Mesh(new TubeGeometry(new LineCurve3(new Vector3(), UP), this.shape[0], radius, this.shape[1]), material);
    const g = this.mesh.geometry;
    const place = new Float32Array(3 * g.attributes.position.count);
    for (let i = 0; i < place.length / 3; i++) place.set([0.0007 * Math.floor(i / 11), 0.002 * Math.sin((i % 11) * 0.628), 0.002 * Math.cos((i % 11) * 0.628)], 3 * i);
    g.setAttribute('rest', new BufferAttribute(place, 3));
    g.setAttribute('open', new BufferAttribute(new Float32Array(place.length / 3).fill(1), 1));
  }

  follow(points) {
    const next = new TubeGeometry(new CatmullRomCurve3(points), this.shape[0], this.radius, this.shape[1]);
    for (const name of ['position', 'normal']) this.mesh.geometry.attributes[name].copy(next.attributes[name]).needsUpdate = true;
    next.dispose();
  }
}

/** The fatty sheet of peritoneum that fills the triangle and hides the duct and the artery. Its shape is ours; it follows the ducts, the neck and the liver. */
class Sheet {
  constructor() {
    this.rows = 44;
    this.around = 56;
    this.pulled = new Vector3(); // how far the hook has lifted the place it caught
    this.caught = -1;
    const index = [];
    const rest = [];
    for (let r = 0; r <= this.rows; r++) for (let a = 0; a <= this.around; a++) {
      rest.push(0.00055 * r, 0.004 * Math.cos((2 * Math.PI * a) / this.around), 0.007 * Math.sin((2 * Math.PI * a) / this.around));
      const i = r * (this.around + 1) + a;
      if (r < this.rows && a < this.around) index.push(i, i + 1, i + this.around + 1, i + 1, i + this.around + 2, i + this.around + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(rest.length), 3));
    g.setAttribute('rest', new BufferAttribute(Float32Array.from(rest), 3));
    g.setAttribute('open', new BufferAttribute(new Float32Array(rest.length / 3).fill(1), 1));
    g.setIndex(index);
    this.triangles = index;
    this.base = new Float32Array(rest.length); // the places without the hook
    this.mesh = new Mesh(g, FAT);
  }

  get left() { return this.mesh.geometry.attributes.open; }

  /** The nearest place with fat on it, and how far it is. */
  nearest(at) {
    let best = { distance: Infinity, i: -1 };
    const p = new Vector3();
    for (let i = 0; i < this.left.count; i++) {
      if (this.left.getX(i) < 0.4) continue;
      const distance = p.fromArray(this.base, 3 * i).distanceTo(at);
      if (distance < best.distance) best = { distance, i };
    }
    return best;
  }

  /** Takes a bite of fat around a place, on that side of the sheet only. */
  cut(i, reach) {
    const [middle, p] = [new Vector3().fromArray(this.base, 3 * i), new Vector3()];
    const side = Math.sin(angle(i));
    const { left } = this;
    this.#remove([...Array(left.count).keys()].filter((k) => row(i) >= THIN || Math.sin(angle(k)) * side >= -0.05), (k) => Math.min(left.getX(k), MathUtils.smoothstep(p.fromArray(this.base, 3 * k).distanceTo(middle), 0.75 * reach, 1.2 * reach)));
  }

  #remove(places, rest) {
    const { left } = this;
    for (const k of places) {
      left.setX(k, rest(k));
      if (k % 57 === 0) left.setX(k + 56, left.getX(k)); // the sheet closes on itself here
    }
    left.needsUpdate = true;
    const index = [];
    for (let t = 0; t < this.triangles.length; t += 3) {
      const corners = this.triangles.slice(t, t + 3);
      if (corners.some((k) => left.getX(k) > 0.2)) index.push(...corners); // no shadow and no touch where nothing is left
    }
    this.mesh.geometry.setIndex(index);
  }

  /** The last shreds of what had to be cleared come away. */
  tidy() { this.#remove(ALL, () => 0); }

  /** The nearest place of a part that still has fat on it. */
  nextIn(part, at) {
    const p = new Vector3();
    const far = (i) => p.fromArray(this.base, 3 * i).distanceTo(at);
    return PARTS[part].filter((i) => this.left.getX(i) > 0.4).reduce((a, b) => (far(b) < far(a) ? b : a));
  }

  /** Share of a part that is gone. */
  gone(part) { return PARTS[part].filter((i) => this.left.getX(i) < 0.4).length / PARTS[part].length; }

  /** medial, lateral: the two edges, from the junction of the ducts up to the liver. */
  follow(medial, lateral, over) {
    const [m, l] = [new CatmullRomCurve3(medial), new CatmullRomCurve3(lateral)];
    const p = this.mesh.geometry.attributes.position;
    const [a, b, across, along, out, at] = Array.from({ length: 6 }, () => new Vector3());
    let i = 0;
    for (let r = 0; r <= this.rows; r++) {
      const t = r / this.rows;
      m.getPoint(t, a);
      l.getPoint(t, b);
      m.getTangent(t, along).add(l.getTangent(t, at)).normalize();
      across.subVectors(b, a);
      const width = across.length();
      across.divideScalar(width || 1);
      out.crossVectors(along, across).normalize();
      const end = Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * t) * 0.5) * (1 - 0.5 * t ** 6); // thinner at the junction
      for (let k = 0; k <= this.around; k++) {
        const angle = (2 * Math.PI * k) / this.around;
        const lump = 1 + 0.13 * Math.sin(3 * angle + 9 * t) + 0.1 * Math.sin(5 * angle - 23 * t) + 0.07 * Math.sin(8 * angle + 41 * t);
        at.copy(a).addScaledVector(across, width / 2 + (width / 2 + 0.0022) * Math.cos(angle) * lump ** 0.5).addScaledVector(out, 0.0034 * end * Math.sin(angle) * lump).addScaledVector(FRONT, over * Math.sin(Math.PI * t) ** 0.5);
        p.setXYZ(i++, at.x, at.y, at.z);
      }
    }
    this.base.set(p.array);
    if (this.caught >= 0) { // the fat rises like a tent where the hook lifts it
      const top = b.fromArray(this.base, 3 * this.caught);
      for (i = 0; i < p.count; i++) {
        const share = Math.exp(-((at.fromArray(this.base, 3 * i).distanceTo(top) / 0.0032) ** 2));
        if (share > 0.01) p.setXYZ(i, ...at.addScaledVector(this.pulled, share));
      }
    }
    p.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    const { normal } = this.mesh.geometry.attributes;
    for (let r = 0; r <= this.rows; r++) { // the sheet closes on itself: no crease where it meets
      const [first, final] = [r * (this.around + 1), r * (this.around + 1) + this.around];
      at.fromBufferAttribute(normal, first).add(a.fromBufferAttribute(normal, final)).normalize();
      for (const k of [first, final]) normal.setXYZ(k, at.x, at.y, at.z);
    }
  }
}

/** Which parts of the fatty sheet a phase asks for. Places around the sheet run from the edge at the gallbladder over the front to the main duct, and back behind it. */
const row = (i) => Math.floor(i / 57);
const angle = (i) => (2 * Math.PI * (i % 57)) / 56;
const [LATERAL, BOTTOM, TOP] = [-0.05, 10, 42]; // ours: the fat nearer the main duct, or up at the vessels of the liver, stays
const THIN = 34; // from here up only a thin strip wraps the artery, and a bite goes through both sides
const cells = (test) => Array.from({ length: 45 * 57 }, (_, i) => i).filter((i) => i % 57 < 56 && test(row(i), Math.cos(angle(i)), Math.sin(angle(i))));
const PARTS = {
  front: cells((r, c, s) => r > BOTTOM && r < TOP && c > LATERAL && s > 0.1),
  back: cells((r, c, s) => r > BOTTOM && r < THIN && c > LATERAL && s < -0.1),
  window: cells((r, c, s) => c > 0.05 && r > 13 && r < TOP && (r > 25 || c < 0.8) && Math.abs(s) > 0.1), // the space between duct and artery, and the strip on the artery
};

const ALL = cells((r, c) => r > BOTTOM && c > LATERAL);

/** The assistant's grasper: a shaft from the helper's port and two jaws. The origin is between the jaws, and the shaft points up. */
function makeGrasper() {
  const steel = new MeshStandardMaterial({ color: '#b9bfc2', roughness: 0.3, metalness: 0.9 });
  const shaft = new Mesh(new CylinderGeometry(0.0025, 0.0025, 1, 20).translate(0, 0.5, 0), steel);
  shaft.position.y = 0.018;
  const jaws = [-1, 1].map((s) => {
    const jaw = new Mesh(new CylinderGeometry(0.0019, 0.0013, 0.022, 10).scale(1, 1, 0.65), steel);
    jaw.position.set(s * 0.0017, 0.008, 0);
    jaw.rotation.z = s * -0.08;
    return jaw;
  });
  return new Group().add(shaft, ...jaws);
}

/** Soft grey puffs that wait unseen until the hook burns. */
function makeSmoke() {
  if (typeof document === 'undefined') return []; // the tests have no page
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const pen = canvas.getContext('2d');
  const shade = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  shade.addColorStop(0, '#ffffff');
  shade.addColorStop(1, '#ffffff00');
  pen.fillStyle = shade;
  pen.fillRect(0, 0, 64, 64);
  const map = new CanvasTexture(canvas);
  return Array.from({ length: 10 }, () => Object.assign(new Sprite(new SpriteMaterial({ map, color: '#c9c4bd', opacity: 0, depthWrite: false })), { visible: false }));
}

/** Everything the endoscope sees of the patient, and the assistant's grasper. */
export class AnatomyView {
  static async load() {
    const { scene } = await loadShapes('./anatomy.glb');
    return new AnatomyView(Object.fromEntries(scene.children.map((o) => [o.name, o.geometry])));
  }

  constructor(shapes) {
    this.root = new Group();
    this.root.position.copy(ORGANS);
    this.meshes = {};
    this.liver = new Group(); // turns when the liver is lifted
    this.root.add(this.liver);
    for (const [name, material] of Object.entries(TISSUE)) {
      const g = shapes[name];
      deinterleaveGeometry(g);
      g.setAttribute('open', g.attributes._open);
      if (name !== 'gallbladder') g.setAttribute('rest', g.attributes.position);
      g.computeVertexNormals();
      this.meshes[name] = new Mesh(g, material);
      if (name !== 'gallbladder') { // these keep their shape, so a search tree finds what an instrument touches quickly
        g.boundsTree = new MeshBVH(g);
        this.meshes[name].raycast = acceleratedRaycast;
      }
      this[name === 'liver' ? 'liver' : 'root'].add(this.meshes[name]);
      if (name === 'stomach' || name === 'duodenum') this.meshes[name].position.copy(SUNK);
    }
    const soft = this.meshes.gallbladder.geometry;
    this.organs = new Organs(Float32Array.from(soft.attributes.position.array), Uint32Array.from(soft.index.array), soft.attributes._bed.array);
    soft.setAttribute('rest', soft.attributes.position.clone());
    this.meshes.gallbladder.frustumCulled = false;

    this.duct = new Tube(this.organs.duct.length, 0.0019, DUCT);
    this.artery = new Tube(this.organs.artery.length, 0.0008, ARTERY); // 1.6 mm wide in PMC9815782
    this.sheet = new Sheet();
    const bean = new SphereGeometry(1, 24, 16).scale(0.0034, 0.0022, 0.0023); // the cystic lymph node. Place and size are ours
    bean.setAttribute('rest', bean.attributes.position);
    bean.setAttribute('open', new BufferAttribute(new Float32Array(bean.attributes.position.count).fill(1), 1));
    this.meshes.node = new Mesh(bean, NODE);
    for (const mesh of [this.duct.mesh, this.artery.mesh, this.sheet.mesh]) mesh.frustumCulled = false;
    this.root.add(this.duct.mesh, this.artery.mesh, this.sheet.mesh, this.meshes.node);

    this.grasper = makeGrasper();
    this.grasper.visible = false;
    this.root.add(this.grasper);
    this.port = HELPER.clone().sub(ORGANS);

    // The main duct and the right hepatic artery lie hidden under the peritoneum. Only heat needs their places, and only where the sheet covers them.
    for (const name of ['mainDuct', 'artery']) {
      const p = shapes[name].attributes.position;
      this[`${name}Points`] = Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i)).filter((q) => q.x > -0.014 && q.z > -0.02 && q.z < 0.03);
    }
    this.pools = [];
    this.smoke = makeSmoke();
    if (this.smoke.length) this.root.add(...this.smoke);

    this.marks = new Group(); // what the learner has found
    this.root.add(this.marks);
    this.root.traverse((o) => { o.layers.set(INSIDE); o.castShadow = o.receiveShadow = true; });
    this.ray = new Raycaster();
    this.ray.layers.set(INSIDE);
    this.draw();
  }

  /** at: where the learner's jaws are, in the room, or null. */
  update(dt, at = null) {
    for (const pool of [...this.pools]) { // it spreads, or the assistant rinses it away
      const { goal, speed } = pool.userData;
      for (const axis of ['x', 'z']) pool.scale[axis] += (goal - pool.scale[axis]) * Math.min(1, speed * dt);
      if (goal === 0 && pool.scale.x < 0.03) { this.root.remove(pool); this.pools.splice(this.pools.indexOf(pool), 1); }
    }
    for (const puff of this.smoke) {
      puff.material.opacity = Math.max(0, puff.material.opacity - 0.22 * dt);
      puff.visible = puff.material.opacity > 0;
      puff.position.y += 0.012 * dt;
      puff.scale.addScalar(0.009 * dt);
    }
    const { organs } = this;
    if (at) organs.pullTo(at.clone().sub(ORGANS), dt);
    else organs.update(dt);
    this.draw();
  }

  draw() {
    const { organs } = this;
    const soft = this.meshes.gallbladder.geometry;
    soft.attributes.position.array.set(organs.tissue.pos.subarray(0, 3 * organs.count));
    soft.attributes.position.needsUpdate = true;
    soft.computeVertexNormals();
    this.liver.quaternion.copy(organs.turn);
    this.liver.position.copy(organs.onLiver(new Vector3()));

    const duct = organs.duct.map((i) => organs.point(i));
    const artery = organs.artery.map((i) => organs.point(i));
    this.duct.follow([...duct, organs.neck]); // it runs into the neck, without an open end
    this.artery.follow(artery);
    const over = MathUtils.clamp(-organs.neck.x / 0.01, 0, 1) * 0.005; // pulled to his left, the sheet lies over the main duct
    // Edges of the sheet: the main duct, and the cystic duct with the side of the gallbladder.
    this.sheet.follow(places.mainDuct.map(vec), [...(organs.torn ? [organs.hole, organs.hole.clone().lerp(duct.at(-1), 0.5), duct.at(-1)] : duct.filter((_, i) => i % 3 === 0 || i === duct.length - 1)), ...organs.border.slice(1).map((i) => organs.point(i))], over);
    this.meshes.node.position.copy(artery[3]).addScaledVector(FRONT, 0.0042 * (1 - 0.6 * this.sheet.gone('front')) + over); // it sinks to the artery when the fat is gone

    if (this.grasper.visible) {
      const tip = organs.point(organs.fundus);
      const way = this.port.clone().sub(tip);
      const length = way.length();
      this.grasper.position.copy(tip).addScaledVector(way, (1 - this.reach) + 0.002 / length);
      this.grasper.quaternion.setFromUnitVectors(UP, way.normalize());
      this.grasper.children[0].scale.y = length;
    }
    for (const mark of this.marks.children) mark.position.copy(mark.userData.at());
  }

  /** How far the grasper is in: 0 outside, 1 at the gallbladder. */
  reach = 0;

  /** Current place of a landmark, from the organs' origin. */
  landmark(id) {
    if (id === 'node') return this.meshes.node.position.clone();
    if (id === 'duodenum') return DUODENUM.clone();
    const p = vec(places.landmarks[id]);
    return this.organs.onLiver(p);
  }

  /** What a ray from the camera hits first, as { point, name }. */
  hit(camera, at) {
    this.ray.setFromCamera(at, camera);
    this.root.updateMatrixWorld(true);
    this.meshes.gallbladder.geometry.computeBoundingSphere();
    const solid = [...Object.values(this.meshes), this.sheet.mesh];
    const [first] = this.ray.intersectObjects(solid, false);
    return first ? { point: first.point.sub(ORGANS), name: Object.keys(this.meshes).find((n) => this.meshes[n] === first.object) ?? 'sheet' } : null;
  }

  /** The landmark a hit belongs to, or null. */
  static NEAR = { sulcus: 0.013, segment4: 0.013, fissure: 0.011, node: 0.007 }; // metres, ours
  nearest(hit) {
    if (!hit) return null;
    if (hit.name === 'duodenum' || hit.name === 'node') return hit.name;
    const [best] = Object.entries(AnatomyView.NEAR).map(([id, reach]) => [id, this.landmark(id).distanceTo(hit.point) / reach]).sort((a, b) => a[1] - b[1]);
    return best[1] < 1 ? best[0] : null;
  }

  /** Pins a small bead to a landmark that was found. */
  mark(id, point) {
    const bead = new Mesh(new SphereGeometry(0.0013, 16, 12), new MeshBasicMaterial({ color: '#7fe3ee' }));
    const back = this.organs.turn.clone().invert();
    const rest = point.clone().sub(this.organs.onLiver(new Vector3())).applyQuaternion(back);
    const drift = point.clone().sub(this.landmark(id));
    bead.userData.at = ['node', 'duodenum'].includes(id) ? () => this.landmark(id).add(drift) : () => this.organs.onLiver(rest);
    bead.layers.set(INSIDE);
    this.marks.add(bead);
    bead.position.copy(point);
  }

  /** The line that joins the first three landmarks. Dissection stays above it. */
  drawLine() {
    const line = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ color: '#2f7fe0', depthTest: false, transparent: true, opacity: 0.85 }));
    const points = ['sulcus', 'segment4', 'fissure'].map((id) => vec(places.landmarks[id]));
    line.geometry = new TubeGeometry(new CatmullRomCurve3(points), 40, 0.0005, 8);
    line.layers.set(INSIDE);
    line.renderOrder = 5;
    this.liver.add(line);
  }

  /** Bile runs out where the duct tore. */
  leak() { this.pool(new Vector3(0.001, 0.002, -0.003).addScaledVector(FRONT, 0.0062), '#4d4a06', 0.0085); }

  /** A pool of fluid at a place. It spreads to its size until rinse(). */
  pool(at, color, radius, speed = 2.5) {
    const pool = makePool(radius, color, 0.6);
    Object.assign(pool.material, { transparent: true, opacity: 0.82, roughness: 0.15 });
    pool.scale.set(0.15, 1, 0.15);
    pool.quaternion.setFromUnitVectors(UP, FRONT);
    pool.position.copy(at);
    pool.userData = { goal: 1, speed };
    pool.layers.set(INSIDE);
    this.root.add(pool);
    this.pools.push(pool);
    return pool;
  }

  static rinse(pool) { Object.assign(pool.userData, { goal: 0, speed: 1.2 }); }

  /** One small puff of smoke at the hook. */
  puff(at) {
    const old = this.smoke.reduce((a, b) => (a.material.opacity < b.material.opacity ? a : b));
    old.position.copy(at).add(new Vector3(0.002 * (Math.random() - 0.5), 0.001, 0.002 * (Math.random() - 0.5)));
    old.scale.setScalar(0.004);
    old.material.opacity = 0.2;
    old.visible = true;
  }

  /** Metres from a place to the surface of what the hook's heat must not reach. */
  gaps(at) {
    const { organs } = this;
    const p = new Vector3();
    const line = (ids, radius) => { // to the course of a tube
      let best = Infinity;
      for (let i = 1; i < ids.length; i++) best = Math.min(best, new Line3(organs.point(ids[i - 1]), organs.point(ids[i])).closestPointToPoint(at, true, p).distanceTo(at));
      return best - radius;
    };
    const cloud = (points) => points.reduce((best, q) => Math.min(best, q.distanceTo(at)), Infinity);
    return { mainDuct: cloud(this.mainDuctPoints), hepaticArtery: cloud(this.arteryPoints), cysticDuct: line(organs.duct, 0.0019), cysticArtery: line(organs.artery, 0.0008) };
  }

  /**
   * What an instrument is in that it must not enter, and how far, in metres: { in, by }. back: a place on its shaft behind the tip.
   * The liver stops the whole shaft. The bowel and the peritoneum are soft and give way to the shaft, so there only the end counts.
   */
  depth(tip, back) {
    const way = tip.clone().sub(back);
    const length = way.length();
    way.divideScalar(length);
    let deepest = { by: 0 };
    for (const [names, from] of [[['liver'], length], [['duodenum', 'stomach', 'ligament'], 0.015]]) {
      this.ray.set(tip.clone().addScaledVector(way, -from), way);
      this.ray.far = from;
      const [first] = this.ray.intersectObjects(names.map((n) => this.meshes[n]), false);
      if (first && from - first.distance > deepest.by) deepest = { in: names.find((n) => this.meshes[n] === first.object), by: from - first.distance };
    }
    this.ray.far = Infinity;
    return deepest;
  }
}
