// The screen before the operation: what the learner reads, and the labelled robot arm.
import {
  CircleGeometry, DoubleSide, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry, Vector3,
} from 'three';
import { INSTRUMENTS, INTRO, PARTS, REST } from './briefing-text.js';
import { LAMP, Labels } from './labels.js';
import { RobotArm } from './robot-arm.js';
import { Studio, still } from './studio.js';
import { tabs } from './tabs.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text ?? '' }, className && { className });
const SETUP = { SUJ_PSM1_J1: -0.9, SUJ_PSM1_J2: 1.1, SUJ_PSM1_J3: 2.2 };

export class Briefing {
  #reading = 'medical';
  #tab = 'overview';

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
    if (this.labels) this.labels.choose(null);
    else this.#describe();
  }

  /** True while the parts of the arm carry their names. */
  get #named() { return this.#tab === 'robot' && Boolean(this.labels); }

  #describe() {
    const part = this.labels?.chosen;
    $('part-name').textContent = part?.name ?? 'The arm, part by part';
    $('part-text').textContent = part?.[this.#reading] ?? 'Choose a part on the picture to see what it moves. The skin is shown as a ring around the entry point.';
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

    this.labels = new Labels({
      parts: PARTS, root: setup.root, studio: this.studio, points: { entry: this.entry },
      change: (part) => {
        this.point.material.color.set(!part || part.id === 'entry' ? LAMP : '#46646a');
        this.#describe();
      },
    });
    $('stage').hidden = !this.#named;
  }

  /** paint: draws a scene with a camera. */
  render(paint, now, dt) {
    const part = this.labels.chosen;
    const t = (now - this.labels.since) / 1000;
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
    if (this.#named) this.labels.place(area);
  }
}
