// What the watch gears task looks like: the wheels, the plate on its holder, and the trays. All our own design.
import {
  BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, Path, Quaternion, RingGeometry, Shape, SRGBColorSpace, TorusGeometry, Vector2, Vector3,
} from 'three';
import { ARBOR, FINGER, HOLDER, HUB, LEAD_IN, MODULE, PARTS, PIN, PINS, TAB, TRAYS } from './gear-task.js';
import { block, material, solid } from './lab-scene.js';

const MM = 0.001;
const UP = new Vector3(0, 1, 0);

/** The outline of a gear, a tooth at angle 0. */
function outline(teeth, deep = 1) {
  const r = (teeth * MODULE) / 2;
  const points = [];
  for (let i = 0; i < teeth; i++) for (const [part, out] of [[-0.3, -1.1 * deep], [-0.24, 0], [-0.13, 0.75], [0, 1], [0.13, 0.75], [0.24, 0], [0.3, -1.1 * deep]]) {
    const a = ((i + part) * 2 * Math.PI) / teeth;
    points.push(new Vector2((r + out * MODULE) * Math.cos(a), (r + out * MODULE) * Math.sin(a)));
  }
  return points;
}
/** A flat gear with its upper side at top. spokes: how many arms, 0 for none. */
function gear(teeth, low, top, look, spokes = 0) {
  const shape = new Shape(outline(teeth));
  const r = (teeth * MODULE) / 2;
  if (spokes) {
    const [inner, outer, arm] = [HUB + 0.7 * MM, r - 1.1 * MM, 0.42 * MM];
    for (let i = 0; i < spokes; i++) {
      const [a, b] = [(i * 2 * Math.PI) / spokes, ((i + 1) * 2 * Math.PI) / spokes];
      const hole = new Path();
      hole.absarc(0, 0, outer, a + arm / outer, b - arm / outer, false);
      hole.absarc(0, 0, inner, b - arm / inner, a + arm / inner, true);
      shape.holes.push(hole);
    }
  }
  const bevel = 0.04 * MM;
  const g = new ExtrudeGeometry(shape, { depth: (top - low) * MM - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 40 });
  return solid(g.rotateX(-Math.PI / 2), look, 0, low * MM + bevel, 0);
}

/** Rows of small overlapping polished circles, as on the plates of good watches. */
function pearls() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#c9b48a';
  pen.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y <= 1024; y += 34) for (let x = 0; x <= 1024; x += 34) {
    const shine = pen.createConicGradient(0.6, x, y);
    for (const [at, light] of [[0, 0.32], [0.14, 0.02], [0.3, 0.2], [0.5, 0.32], [0.64, 0.02], [0.8, 0.2], [1, 0.32]]) shine.addColorStop(at, `rgba(255,248,226,${light})`);
    pen.fillStyle = '#bda678';
    pen.beginPath(); pen.arc(x, y, 25, 0, 7); pen.fill();
    pen.fillStyle = shine;
    pen.beginPath(); pen.arc(x, y, 25, 0, 7); pen.fill();
    pen.strokeStyle = 'rgba(90,70,35,0.25)';
    pen.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export class GearView {
  root = new Group();

  constructor(task) {
    this.task = task;
    const looks = {
      brass: material('gear', '#e2b765', 0.34, 0.55),
      steel: material('gear', '#dde1e3', 0.26, 0.7),
      blue: material('gear', '#2a4a9c', 0.22, 1),
      dark: material('steel', '#343a3f', 0.42, 0.85),
      black: material('darkPlastic', '#15181a', 0.55),
      ruby: new MeshStandardMaterial({ color: '#c2184a', roughness: 0.12, emissive: '#5a0820', emissiveIntensity: 0.5 }),
      foam: material('foam', '#23465c', 0.9),
      plate: new MeshStandardMaterial({ map: pearls(), roughness: 0.42, metalness: 0.45 }),
    };
    this.looks = looks;
    // The holder, with a tab at each end for the hand that holds it.
    this.plate = new Group();
    this.root.add(this.plate);
    const on = (geometry, look, x, y, z) => { const m = solid(geometry, look, x, y - HOLDER.top, z); this.plate.add(m); return m; };
    on(block(HOLDER.deep, HOLDER.base, HOLDER.wide, 0.0015), looks.dark, 0, HOLDER.base / 2, 0);
    for (const s of [-1, 1]) {
      on(block(TAB.deep, TAB.high, TAB.thick, 0.001), looks.steel, 0, HOLDER.base + TAB.high / 2, s * TAB.z);
      for (const x of [-0.018, 0.018]) on(new CylinderGeometry(0.0024, 0.0024, 0.0012, 28), looks.steel, x, HOLDER.base + 0.0004, s * 0.06);
    }
    const thick = HOLDER.top - HOLDER.base;
    on(new CylinderGeometry(HOLDER.plate, HOLDER.plate, thick, 96), looks.brass, 0, HOLDER.base + thick / 2, 0);
    const face = on(new RingGeometry(0, HOLDER.plate - 0.0004, 96).rotateX(-Math.PI / 2), looks.plate, 0, HOLDER.top + 0.00001, 0);
    face.castShadow = false;
    on(new TorusGeometry(HOLDER.plate + 0.0009, 0.0009, 14, 96).rotateX(Math.PI / 2), looks.steel, 0, HOLDER.base + 0.0006, 0);
    for (const p of PINS) {
      on(new CylinderGeometry(PIN.thick / 2 - 0.00004, PIN.thick / 2, PIN.high, 24), looks.steel, p.x, HOLDER.top + PIN.high / 2, p.z);
      on(new TorusGeometry(0.00085, 0.00025, 12, 40).rotateX(Math.PI / 2), looks.ruby, p.x, HOLDER.top + 0.00002, p.z);
      on(new TorusGeometry(0.0013, 0.00012, 10, 40).rotateX(Math.PI / 2), looks.brass, p.x, HOLDER.top + 0.00002, p.z);
    }
    for (const a of [0.5, 2.4, 4.1, 5.5]) { // blued screws at the edge
      const [x, z] = [0.0166 * Math.cos(a), 0.0166 * Math.sin(a)];
      on(new CylinderGeometry(0.0008, 0.0008, 0.0004, 28), looks.blue, x, HOLDER.top + 0.0002, z);
      on(block(0.0015, 0.00006, 0.0002, 0.00002), looks.black, x, HOLDER.top + 0.0004, z).rotation.y = a * 3;
    }
    const [barrel, balance] = PARTS;
    on(new CylinderGeometry(barrel.r - 0.0002, barrel.r - 0.0002, barrel.high, 64), looks.brass, barrel.x, HOLDER.top + barrel.high / 2, barrel.z);
    on(new CylinderGeometry(0.0011, 0.0011, 0.0003, 32), looks.steel, barrel.x, HOLDER.top + barrel.high, barrel.z);
    on(new TorusGeometry(balance.r - 0.0003, 0.0003, 12, 72).rotateX(Math.PI / 2), looks.brass, balance.x, HOLDER.top + 0.0011, balance.z);
    on(block(2 * balance.r - 0.0005, 0.0003, 0.0006, 0.0001), looks.brass, balance.x, HOLDER.top + 0.0011, balance.z).rotation.y = 0.7;
    on(new CylinderGeometry(0.0004, 0.0004, balance.high, 20), looks.steel, balance.x, HOLDER.top + balance.high / 2, balance.z);
    for (let i = 0; i < 5; i++) on(new TorusGeometry(0.0009 + i * 0.0004, 0.00004, 6, 60).rotateX(Math.PI / 2), looks.blue, balance.x, HOLDER.top + 0.0014, balance.z);

    for (const t of TRAYS) {
      const m = solid(block(t.deep, t.top, t.wide, 0.0014), looks.foam, t.x, t.top / 2, t.z);
      this.root.add(m);
    }
    this.wheels = task.wheels.map((w) => { const m = this.#build(w); this.root.add(m); return m; });

    // Lines for the small picture: the fingertips, and the wheel that is held, seen through.
    this.lines = [['#5fe3ee', 'mine'], ['#ffb347', 'target']].map(([color, name]) => {
      const l = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color, depthTest: false, transparent: true }));
      Object.assign(l, { name, renderOrder: 9, visible: false, frustumCulled: false });
      this.root.add(l);
      return l;
    });
  }

  #build(w) {
    const root = new Group();
    const { brass, steel, blue } = this.looks;
    root.add(gear(w.teeth, ...w.wheel, brass, 5));
    if (w.pinion) root.add(gear(w.leaves, ...w.pinion, steel));
    // The axle, turned from one piece, with the hole for the pin below.
    const [low, high] = [w.hub[0] * MM, w.hub[1] * MM];
    const turned = (list, look) => root.add(solid(new LatheGeometry(list.map(([x, y]) => new Vector2(x, y)), 40), look));
    turned([[PIN.thick / 2, 0], [ARBOR, 0], [ARBOR, w.wheel[0] * MM]], steel);
    turned([[HUB + 0.0004, low], [HUB + 0.0004, low + 0.00025], [HUB, low + 0.0003], [HUB, high - 0.0002], [HUB - 0.0002, high], [0.00045, high], [0.0004, high - 0.0002], [0, high - 0.0002]], w.i === 0 ? steel : w.i === 1 ? blue : steel);
    root.children.forEach((m) => { if (m.geometry.type === 'LatheGeometry') m.material.side = DoubleSide; });
    return root;
  }

  update() {
    const { task } = this;
    this.plate.position.copy(task.plate);
    task.wheels.forEach((w, i) => {
      this.wheels[i].position.copy(w.position);
      this.wheels[i].quaternion.setFromAxisAngle(UP, w.angle).premultiply(w.tilt);
    });
  }

  /** place, turn: the active tool. on: the small picture is being drawn. */
  xray(on, place, turn) {
    const { task } = this;
    const w = task.hand.held;
    const near = w && !w.on && Math.hypot(w.position.x - task.pin(w.i).x, w.position.z - task.pin(w.i).z) < 0.02;
    task.wheels.forEach((o, i) => { this.wheels[i].visible = !(on && o === w && (near || o.on)); });
    for (const l of this.lines) l.visible = on;
    if (!on) return;
    const light = Math.hypot(place.x - task.plate.x, place.z - task.plate.z) < 0.02; // dark lines over the light plate
    this.lines[0].material.color.set(light ? '#0038c8' : '#5fe3ee');
    this.lines[1].material.color.set(light ? '#e04c00' : '#ffb347');
    const [mine, target] = [[], []];
    const ring = (list, x, y, z, points, angle = 0) => { // points around a middle
      const q = new Quaternion().setFromAxisAngle(UP, angle);
      const at = points.map((p) => new Vector3(p.x, 0, -p.y).applyQuaternion(q).add(new Vector3(x, y, z)).toArray());
      at.forEach((p, i) => list.push(...p, ...at[(i + 1) % at.length]));
    };
    const round = (r) => Array.from({ length: 40 }, (_, i) => new Vector2(r * Math.cos((i * Math.PI) / 20), r * Math.sin((i * Math.PI) / 20)));
    for (const s of [-1, 1]) {
      const [a, b] = [task.hand.half, FINGER.wide / 2];
      const c = [[a, -b], [a, b], [a + FINGER.thick, b], [a + FINGER.thick, -b]].map(([x, y]) => new Vector3(s * x, y, 0).applyQuaternion(turn).add(place).toArray());
      c.forEach((p, i) => mine.push(...p, ...c[(i + 1) % 4]));
    }
    if (w && (near || w.on)) {
      const { x, y, z } = w.position;
      ring(mine, x, y, z, round(PIN.thick / 2 + LEAD_IN));
      ring(mine, x, y, z, round((w.teeth * MODULE) / 2 + MODULE));
      if (w.leaves) ring(mine, x, y, z, outline(w.leaves), w.angle);
      const pin = task.pin(w.i);
      ring(target, pin.x, y, pin.z, round(PIN.thick / 2));
      const before = task.wheels[w.i - 1];
      if (before?.on) ring(target, before.position.x, y, before.position.z, outline(before.teeth), before.angle);
    }
    this.lines[0].geometry.setAttribute('position', new Float32BufferAttribute(mine, 3));
    this.lines[1].geometry.setAttribute('position', new Float32BufferAttribute(target, 3));
  }
}
