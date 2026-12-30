// The screen before the operation: what the learner reads, and the labelled robot arm.
import {
  CircleGeometry, DoubleSide, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, RingGeometry, SphereGeometry, Vector3,
} from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { INSTRUMENTS, INTRO, PARTS, REST } from './briefing-text.js';
import { addGrain } from './load-robot.js';
import { RobotArm } from './robot-arm.js';
import { Studio, still, tabs } from './studio.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text ?? '' }, className && { className });
const SETUP = { SUJ_PSM1_J1: -0.9, SUJ_PSM1_J2: 1.1, SUJ_PSM1_J3: 2.2 };
const LAMP = '#f2c572';

export class Briefing {
  #reading = 'medical';
  #tab = 'overview';
  #part = null;
  #since = 0;

  constructor() {
    for (const b of document.querySelectorAll('#reading button')) b.onclick = () => this.#read(b.value);
    const open = tabs((name) => this.#open(name));
    this.#read('medical');
    open('overview');
  }

  #read(reading) {
    this.#reading = reading;
    for (const b of document.querySelectorAll('#reading button')) b.setAttribute('aria-pressed', b.value === reading);
    $('about').textContent = INTRO[reading];
    $('instruments').replaceChildren(...INSTRUMENTS.flatMap((i) => [el('dt', i.name), el('dd', i[reading])]));
    this.#describe();
  }

  #open(tab) {
    this.#tab = tab;
    $('stage').hidden = !this.#named;
    this.#choose(null);
  }

  /** True while the parts of the arm carry their names. */
  get #named() { return this.#tab === 'robot' && Boolean(this.labels); }

  #choose(part) {
    this.#part = part;
    this.#since = performance.now();
    for (const { button, id } of this.labels ?? []) button.setAttribute('aria-pressed', id === part?.id);
    for (const [name, materials] of Object.entries(this.materials ?? {})) {
      const active = name === part?.id;
      for (const material of materials.values()) {
        const { color, emissive, glow } = material.userData;
        if (active) material.emissive.set(LAMP).multiplyScalar(0.28);
        else material.emissive.copy(emissive);
        material.emissiveIntensity = active ? 1 : part ? 0.2 * glow : glow;
        material.color.copy(color).multiplyScalar(part && !active ? 0.22 : 1);
      }
    }
    this.point?.material.color.set(!part || part.id === 'entry' ? LAMP : '#6b5730');
    this.#describe();
  }

  #describe() {
    $('part-name').textContent = this.#part?.name ?? 'The arm, part by part';
    $('part-text').textContent = this.#part?.[this.#reading] ?? 'Choose a part on the picture to see what it moves. The skin is shown as a ring around the entry point.';
  }

  /** Builds the labelled arm once the robot's shapes are loaded. */
  setModel(specs, library, environment) {
    const setup = new RobotArm(specs.setup.filter((j) => j.child.includes('PSM1') && j.child !== 'SUJ_PSM1_L0'));
    setup.root.rotation.x = -Math.PI / 2; // the source uses Z as up, three.js uses Y
    for (const [name, value] of Object.entries(SETUP)) setup.set(name, value);
    this.arm = new RobotArm(specs.maryland);
    setup.links.SUJ_PSM1_RCM.add(this.arm.root);
    setup.attachMeshes(library);
    this.arm.attachMeshes(library);

    // Each part gets its own materials, so one can light up while the others go dark.
    this.materials = {};
    const partOf = (o) => PARTS.find((p) => p.links.includes(o.name)) ?? (o.parent && partOf(o.parent));
    setup.root.traverse((o) => {
      if (!o.isMesh) return;
      const { id } = partOf(o);
      const own = this.materials[id] ??= new Map(); // shared material -> this part's copy
      if (!own.has(o.material)) {
        const material = o.material.clone();
        addGrain(material); // a copy loses it
        material.userData = { color: material.color.clone(), emissive: material.emissive.clone(), glow: material.emissiveIntensity };
        own.set(o.material, material);
      }
      o.material = own.get(o.material);
    });

    for (const [name, value] of Object.entries(REST)) this.arm.set(name, value);
    setup.root.updateMatrixWorld(true);
    this.entry = this.arm.worldPosition('PSM1_RCM_link');
    const base = this.arm.worldPosition('PSM1_base_link');
    const up = new Vector3(0, 1, 0);
    const side = this.entry.clone().sub(base).setY(0).normalize().cross(up);
    this.studio = new Studio(environment, setup.root, side.applyAxisAngle(up, 0.5).setY(0.28)); // three-quarter view
    this.scene = this.studio.scene;
    this.camera = this.studio.camera;

    this.point = new Mesh(new SphereGeometry(0.009, 24, 16), new MeshBasicMaterial({ color: LAMP }));
    this.point.position.copy(this.entry);
    const skin = new Mesh(new CircleGeometry(0.11, 64), new MeshStandardMaterial({ color: '#c98f74', roughness: 0.6, transparent: true, opacity: 0.25, side: DoubleSide, depthWrite: false }));
    const edge = new Mesh(new RingGeometry(0.108, 0.111, 64), new MeshBasicMaterial({ color: '#e0b39c', side: DoubleSide }));
    for (const m of [skin, edge]) { m.rotation.x = -Math.PI / 2; m.position.copy(this.entry); }
    this.skin = [this.point, skin, edge];
    this.scene.add(...this.skin);

    this.scene.updateMatrixWorld(true);

    this.labels = PARTS.map((part) => {
      const button = el('button', part.name);
      button.type = 'button';
      button.onpointerenter = (e) => { if (e.pointerType === 'mouse') this.#choose(part); };
      button.onfocus = () => this.#choose(part);
      button.onclick = () => { this.#choose(part); $('tab-robot').scrollIntoView({ block: 'nearest' }); };
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      $('leaders').append(line);
      $('stage').append(button);
      return { id: part.id, part, button, line, anchor: this.#anchor(part) };
    });
    $('stage').hidden = !this.#named;
  }

  /** The spot a label points at: a visible point near the middle of what can be seen of the part. */
  #anchor(part) {
    if (part.id === 'entry') return { object: this.scene, at: this.entry.clone() };
    const eye = this.studio.middle.clone().addScaledVector(this.studio.from, 3);
    const meshes = [];
    this.scene.traverse((o) => { if (o.isMesh && o.material !== this.point.material && !o.material.transparent) meshes.push(o); });
    for (const m of meshes) { m.geometry.boundsTree ??= new MeshBVH(m.geometry, { indirect: true }); m.raycast = acceleratedRaycast; } // the search below is 100 times faster with it
    const copies = [...this.materials[part.id].values()];
    const own = meshes.filter((m) => copies.includes(m.material));
    const ray = new Raycaster();
    const seen = [];
    for (const mesh of own) {
      const { position } = mesh.geometry.attributes;
      for (let i = 0; i < position.count; i += Math.ceil(position.count / 40)) {
        const at = mesh.localToWorld(new Vector3().fromBufferAttribute(position, i));
        ray.set(eye, at.clone().sub(eye).normalize());
        const hit = ray.intersectObjects(meshes, false)[0];
        if (hit && own.includes(hit.object)) seen.push({ mesh: hit.object, at: hit.point });
      }
    }
    const middle = seen.reduce((sum, p) => sum.addScaledVector(p.at, 1 / seen.length), new Vector3());
    const best = seen.reduce((a, b) => (b.at.distanceTo(middle) < a.at.distanceTo(middle) ? b : a));
    return { object: best.mesh, at: best.mesh.worldToLocal(best.at.clone()) };
  }

  /** paint: draws a scene with a camera. */
  render(paint, now, dt) {
    const part = this.#part;
    const t = (now - this.#since) / 1000;
    for (const name of ['yaw', 'pitch', 'insertion', 'roll', 'wrist_pitch', 'wrist_yaw', 'jaw']) {
      const swing = still.matches ? 0 : (part?.moves[name] ?? 0) * Math.sin(t * 1.6 - (name === 'pitch' || name === 'wrist_yaw' ? Math.PI / 2 : 0));
      const goal = (REST[name] ?? 0) + swing;
      this.arm.set(name, MathUtils.damp(this.arm.get(name), goal, 6, dt));
    }
    for (const o of this.skin) o.visible = this.#named;
    this.scene.updateMatrixWorld(true);

    const side = this.#named ? Math.min(150, Studio.area().w * 0.28) : 0; // room for the names
    const area = this.studio.aim(now, dt, { side, close: part?.close ? this.arm.tipPosition() : null, hold: this.#named });
    paint(this.scene, this.camera);
    if (this.#named) this.#placeLabels(area);
  }

  #placeLabels(area) {
    for (const l of this.labels) {
      const p = l.anchor.object.localToWorld(l.anchor.at.clone()).project(this.camera);
      l.x = ((p.x + 1) / 2) * innerWidth;
      l.y = ((1 - p.y) / 2) * innerHeight;
    }
    // Sides and order are settled once per window size, so names stay put while the arm moves.
    const key = `${area.x},${area.w},${area.h}`;
    if (key !== this.placed) {
      this.placed = key;
      const order = [...this.labels].sort((a, b) => a.x - b.x);
      const half = Math.ceil(order.length / 2);
      for (const [side, list] of [['left', order.slice(0, half)], ['right', order.slice(half)]]) {
        list.sort((a, b) => a.y - b.y).forEach((l, i) => {
          l.side = side;
          l.row = area.y + area.h * (0.1 + (0.8 * (i + 0.5)) / list.length);
          l.button.style.top = `${l.row}px`;
          l.button.style.left = side === 'left' ? `${area.x + 12}px` : 'auto';
          l.button.style.right = side === 'right' ? '12px' : 'auto';
        });
      }
      for (const l of this.labels) l.width = l.button.offsetWidth;
    }
    for (const l of this.labels) {
      const [from, to] = l.side === 'left' ? [area.x + 12 + l.width + 6, 22] : [innerWidth - 12 - l.width - 6, -22];
      l.line.setAttribute('points', `${from},${l.row} ${from + to},${l.row} ${l.x.toFixed(1)},${l.y.toFixed(1)}`);
      l.line.classList.toggle('on', l.id === this.#part?.id);
      l.line.style.visibility = this.#part?.close && l.id !== this.#part.id ? 'hidden' : 'visible'; // their parts are out of the picture
    }
  }
}
