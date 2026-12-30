// The screen before the operation: what the learner reads, and the labelled robot arm.
import {
  Box3, CanvasTexture, CircleGeometry, DirectionalLight, DoubleSide, HemisphereLight, MathUtils, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PerspectiveCamera, Raycaster, RingGeometry, SRGBColorSpace, Scene, SphereGeometry, Vector3,
} from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { INSTRUMENTS, INTRO, PARTS, REST } from './briefing-text.js';
import { addGrain } from './load-robot.js';
import { RobotArm } from './robot-arm.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text ?? '' }, className && { className });
const SETUP = { SUJ_PSM1_J1: -0.9, SUJ_PSM1_J2: 1.1, SUJ_PSM1_J3: 2.2 };
const LAMP = '#f2c572';
const UP = new Vector3(0, 1, 0);
const TABS = '#intro [aria-controls]';
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** A dark studio wall with a soft pool of light behind the arm. */
function backdrop() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1024, height: 640 });
  const pen = canvas.getContext('2d');
  const light = pen.createRadialGradient(680, 270, 0, 680, 270, 760);
  for (const [at, colour] of [[0, '#494f58'], [0.35, '#343940'], [0.7, '#22252a'], [1, '#191b1f']]) light.addColorStop(at, colour);
  pen.fillStyle = light;
  pen.fillRect(0, 0, 1024, 640);
  const picture = pen.getImageData(0, 0, 1024, 640);
  for (let i = 0; i < picture.data.length; i += 4) { // a little noise, or the dark steps show as rings
    const noise = Math.random() * 3 - 1.5;
    for (let c = 0; c < 3; c++) picture.data[i + c] += noise;
  }
  pen.putImageData(picture, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export class Briefing {
  #reading = 'medical';
  #tab = 'overview';
  #part = null;
  #since = 0;

  constructor() {
    for (const b of document.querySelectorAll('#reading button')) b.onclick = () => this.#read(b.value);
    for (const b of document.querySelectorAll(TABS)) b.onclick = () => this.#open(b.value);
    $('intro').onkeydown = (e) => { if (e.key === 'Escape') this.#open('overview'); };
    this.#read('medical');
    this.#open('overview');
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
    for (const b of document.querySelectorAll(TABS)) {
      b.setAttribute('aria-expanded', b.value === tab);
      $(b.getAttribute('aria-controls')).hidden = b.value !== tab;
    }
    $('text').scrollTop = 0;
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
    this.scene = new Scene();
    this.scene.background = backdrop();
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.5;
    const key = new DirectionalLight('#fff3e2', 3.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 8 });
    key.shadow.normalBias = 0.004;
    key.shadow.radius = 4;
    const rim = new DirectionalLight('#dbe8f5', 3);
    this.scene.add(key, rim, new HemisphereLight('#c9d6e6', '#10141a', 0.3));

    const setup = new RobotArm(specs.setup.filter((j) => j.child.includes('PSM1') && j.child !== 'SUJ_PSM1_L0'));
    setup.root.rotation.x = -Math.PI / 2; // the source uses Z as up, three.js uses Y
    for (const [name, value] of Object.entries(SETUP)) setup.set(name, value);
    this.arm = new RobotArm(specs.maryland);
    setup.links.SUJ_PSM1_RCM.add(this.arm.root);
    setup.attachMeshes(library);
    this.arm.attachMeshes(library);
    this.scene.add(setup.root);

    // Each part gets its own materials, so one can light up while the others go dark.
    this.materials = {};
    const partOf = (o) => PARTS.find((p) => p.links.includes(o.name)) ?? (o.parent && partOf(o.parent));
    this.scene.traverse((o) => {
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
    this.entry = this.arm.worldPosition('PSM1_RCM_link');
    this.point = new Mesh(new SphereGeometry(0.009, 24, 16), new MeshBasicMaterial({ color: LAMP }));
    this.point.position.copy(this.entry);
    const skin = new Mesh(new CircleGeometry(0.11, 64), new MeshStandardMaterial({ color: '#c98f74', roughness: 0.6, transparent: true, opacity: 0.25, side: DoubleSide, depthWrite: false }));
    const edge = new Mesh(new RingGeometry(0.108, 0.111, 64), new MeshBasicMaterial({ color: '#e0b39c', side: DoubleSide }));
    for (const m of [skin, edge]) { m.rotation.x = -Math.PI / 2; m.position.copy(this.entry); }
    this.skin = [this.point, skin, edge];
    this.scene.add(...this.skin);

    this.scene.updateMatrixWorld(true);
    const base = this.arm.worldPosition('PSM1_base_link');
    const side = this.entry.clone().sub(base).setY(0).normalize().cross(new Vector3(0, 1, 0));
    this.from = side.applyAxisAngle(new Vector3(0, 1, 0), 0.5).setY(0.28).normalize(); // three-quarter view
    this.camera = new PerspectiveCamera(28, 1, 0.02, 20);

    // How much room the robot takes, seen from there.
    const turn = new Matrix4().lookAt(this.from, new Vector3(), UP);
    const back = turn.clone().invert();
    const seen = new Box3();
    setup.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingBox();
      seen.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld.clone().premultiply(back)));
    });
    this.size = seen.getSize(new Vector3());
    this.middle = seen.getCenter(new Vector3()).applyMatrix4(turn);
    this.target = this.middle.clone();
    key.position.set(1.4, 2.4, 2.2).applyMatrix4(turn).add(this.middle); // from the right, above and in front
    rim.position.set(-2.2, 1.6, -2).applyMatrix4(turn).add(this.middle); // behind, on the left: it draws the outline
    for (const light of [key, rim]) { light.target.position.copy(this.middle); this.scene.add(light.target); }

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
    const eye = this.middle.clone().addScaledVector(this.from, 3);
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

  /** The free part of the window, beside or above the text. */
  static area() {
    const { top } = $('intro').getBoundingClientRect();
    if (top > 40) return { x: 0, y: 0, w: innerWidth, h: top };
    const x = $('words').getBoundingClientRect().right;
    const y = document.querySelector('#intro header').getBoundingClientRect().bottom;
    return { x, y, w: innerWidth - x, h: document.querySelector('#intro footer').getBoundingClientRect().top - y };
  }

  /** Moves the middle of a camera's picture to the middle of the free area. */
  static centre(camera, { x, y, w, h }) {
    camera.setViewOffset(innerWidth, innerHeight, innerWidth / 2 - x - w / 2, innerHeight / 2 - y - h / 2, innerWidth, innerHeight);
  }

  /** paint: draws a scene with a camera. */
  render(paint, now, dt) {
    const area = Briefing.area();
    const part = this.#part;
    const t = (now - this.#since) / 1000;
    for (const name of ['yaw', 'pitch', 'insertion', 'roll', 'wrist_pitch', 'wrist_yaw', 'jaw']) {
      const swing = still.matches ? 0 : (part?.moves[name] ?? 0) * Math.sin(t * 1.6 - (name === 'pitch' || name === 'wrist_yaw' ? Math.PI / 2 : 0));
      const goal = (REST[name] ?? 0) + swing;
      this.arm.set(name, MathUtils.damp(this.arm.get(name), goal, 6, dt));
    }
    for (const o of this.skin) o.visible = this.#named;
    this.scene.updateMatrixWorld(true);

    const close = Boolean(part?.close);
    const [w, h] = close ? [0.09, 0.09] : [this.size.x * 1.06, this.size.y * 1.06];
    const { camera } = this;
    const labels = this.#named ? Math.min(150, area.w * 0.28) : 0; // room for the names on both sides
    const reach = (Math.max(h / area.h, w / Math.max(80, area.w - 2 * labels)) * innerHeight) / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    const quick = still.matches || !this.distance ? 1e3 : 5;
    this.distance = MathUtils.damp(this.distance ?? reach, reach, quick, dt || 1);
    const goal = close ? this.arm.tipPosition() : this.middle;
    for (const axis of ['x', 'y', 'z']) this.target[axis] = MathUtils.damp(this.target[axis], goal[axis], quick, dt || 1);
    // The view drifts slowly round the arm, and holds still while the parts are named.
    this.turn = MathUtils.damp(this.turn ?? 0, this.#named || still.matches ? 0 : 0.16 * Math.sin(now / 7000), 2, dt);
    camera.position.copy(this.from).applyAxisAngle(UP, this.turn).multiplyScalar(this.distance).add(this.target);
    camera.lookAt(this.target);
    camera.aspect = innerWidth / innerHeight;
    Briefing.centre(camera, area);
    camera.updateMatrixWorld();
    paint(this.scene, camera);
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
