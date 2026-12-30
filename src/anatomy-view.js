import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, Group, LineCurve3, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  Quaternion, Raycaster, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { deinterleaveGeometry } from 'three/addons/utils/BufferGeometryUtils.js';
import places from './anatomy-places.json' with { type: 'json' };
import { INSIDE, makePool } from './field-view.js';
import { Organs } from './organs.js';
import { HELPER, ORGANS } from './theatre-layout.js';

const vec = (a) => new Vector3(...a);
const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0.05, 0.75, -0.66).normalize(); // out of the triangle, towards the endoscope
const SUNK = new Vector3(-0.012, -0.007, -0.014); // with his head and right side up, the stomach and duodenum sink away from the liver. How far is ours

/** Living tissue: wet, uneven in colour, darker in deep gaps. Colours are ours, matched by eye. spots: size of the pattern, per metre. */
function wet(color, second, { spots = 260, bump = 0.12, roughness = 0.42, veins = 0 } = {}) {
  const material = new MeshPhysicalMaterial({ color, roughness, clearcoat: 0.2, clearcoatRoughness: 0.3, envMapIntensity: 0.12 });
  const other = new Color(second);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { other: { value: other } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 rest;\nattribute float open;\nvarying vec3 vRest;\nvarying float vOpen;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;\nvOpen = open;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRest;
varying float vOpen;
uniform vec3 other;
float speck(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cloud(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(speck(i), speck(i + vec3(1, 0, 0)), f.x), mix(speck(i + vec3(0, 1, 0)), speck(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(speck(i + vec3(0, 0, 1)), speck(i + vec3(1, 0, 1)), f.x), mix(speck(i + vec3(0, 1, 1)), speck(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float layers(vec3 p) { return 0.55 * cloud(p) + 0.3 * cloud(2.1 * p + 7.0) + 0.15 * cloud(4.3 * p + 3.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float tone = layers(vRest * ${spots.toFixed(1)});
  diffuseColor.rgb = mix(diffuseColor.rgb, other, smoothstep(0.3, 0.75, tone));
  float fine = 1.0 - smoothstep(0.0, 0.022, abs(layers(vRest * 170.0 + 11.0) - 0.5)); // thin branching vessels
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.015, 0.02), ${veins.toFixed(2)} * fine);
  diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(0.05, 0.75, vOpen));
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 q = vRest * ${(spots * 3).toFixed(1)};
  float here = layers(q);
  normal = normalize(normal + ${bump.toFixed(3)} * 4.0 * (vec3(layers(q + vec3(0.3, 0, 0)), layers(q + vec3(0, 0.3, 0)), layers(q + vec3(0, 0, 0.3))) - here));
}`);
  };
  material.customProgramCacheKey = () => `wet ${spots} ${bump} ${veins}`;
  return material;
}

const TISSUE = {
  liver: wet('#5e2018', '#521a13', { spots: 700, bump: 0.035, roughness: 0.52 }),
  gallbladder: wet('#6d7a62', '#8a8762', { spots: 130, bump: 0.03, roughness: 0.32, veins: 0.3 }),
  ligament: wet('#d9a24f', '#c67a4c', { spots: 230, bump: 0.16, veins: 0.2 }),
  duodenum: wet('#c77762', '#b55f50', { spots: 190, bump: 0.08, veins: 0.18 }),
  stomach: wet('#cf8873', '#bf7261', { spots: 150, bump: 0.07, veins: 0.18 }),
};
const FAT = wet('#e0b04e', '#d08c42', { spots: 300, bump: 0.2, veins: 0.35 });
const DUCT = wet('#8f9a5a', '#a5a468', { spots: 200, bump: 0.05, veins: 0.3 });
const ARTERY = wet('#a8322a', '#bc4a3c', { spots: 200, bump: 0.04 });
const NODE = wet('#a0584c', '#b8705c', { spots: 300, bump: 0.06 });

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
    this.rows = 22;
    this.around = 28;
    const index = [];
    const rest = [];
    for (let r = 0; r <= this.rows; r++) for (let a = 0; a <= this.around; a++) {
      rest.push(0.0011 * r, 0.004 * Math.cos((2 * Math.PI * a) / this.around), 0.007 * Math.sin((2 * Math.PI * a) / this.around));
      const i = r * (this.around + 1) + a;
      if (r < this.rows && a < this.around) index.push(i, i + 1, i + this.around + 1, i + 1, i + this.around + 2, i + this.around + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(rest.length), 3));
    g.setAttribute('rest', new BufferAttribute(Float32Array.from(rest), 3));
    g.setAttribute('open', new BufferAttribute(new Float32Array(rest.length / 3).fill(1), 1));
    g.setIndex(index);
    this.mesh = new Mesh(g, FAT);
    this.mesh.material.side = DoubleSide;
  }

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
    p.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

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

/** Everything the endoscope sees of the patient, and the assistant's grasper. */
export class AnatomyView {
  static async load() {
    const { scene } = await new GLTFLoader().loadAsync('./anatomy.glb');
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

    this.marks = new Group(); // what the learner has found
    this.root.add(this.marks);
    this.root.traverse((o) => o.layers.set(INSIDE));
    this.ray = new Raycaster();
    this.ray.layers.set(INSIDE);
    this.draw();
  }

  /** at: where the learner's jaws are, in the room, or null. */
  update(dt, at = null) {
    if (this.pool) for (const axis of ['x', 'z']) this.pool.scale[axis] += (1 - this.pool.scale[axis]) * Math.min(1, 2.5 * dt); // the bile spreads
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
    this.duct.follow(duct);
    this.artery.follow(artery);
    const over = MathUtils.clamp(-organs.neck.x / 0.01, 0, 1) * 0.005; // pulled to his left, the sheet lies over the main duct
    // Edges of the sheet: the main duct, and the cystic duct with the side of the gallbladder.
    this.sheet.follow(places.mainDuct.map(vec), [...(organs.torn ? [organs.hole, organs.hole.clone().lerp(duct.at(-1), 0.5), duct.at(-1)] : duct.filter((_, i) => i % 3 === 0 || i === duct.length - 1)), ...organs.border.slice(1).map((i) => organs.point(i))], over);
    const middle = artery[4].clone().lerp(organs.neck, 0.25);
    this.meshes.node.position.copy(middle).addScaledVector(FRONT, 0.0042 + over);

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
    const p = vec(places.landmarks[id]);
    return id === 'duodenum' ? p.add(SUNK) : this.organs.onLiver(p);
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
  leak() {
    const pool = this.pool = makePool(0.0085, '#4d4a06', 0.6);
    Object.assign(pool.material, { transparent: true, opacity: 0.82, roughness: 0.15 });
    pool.scale.set(0.15, 1, 0.15);
    pool.quaternion.setFromUnitVectors(UP, FRONT);
    pool.position.set(0.001, 0.002, -0.003).addScaledVector(FRONT, 0.0062);
    pool.layers.set(INSIDE);
    this.root.add(pool);
  }

  /** How far the straight shaft of an instrument goes into something it must not enter, in metres. */
  depth(tip, back) {
    const way = tip.clone().sub(back);
    const length = way.length();
    this.ray.set(back, way.divideScalar(length));
    this.ray.far = length;
    const [first] = this.ray.intersectObjects(['liver', 'duodenum', 'stomach', 'ligament'].map((n) => this.meshes[n]), false);
    this.ray.far = Infinity;
    return first ? length - first.distance : 0;
  }
}
