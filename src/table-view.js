import {
  BoxGeometry, CircleGeometry, CylinderGeometry, Group, LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, TorusGeometry,
  TubeGeometry, CatmullRomCurve3, Matrix4, Vector2, Vector3,
} from 'three';
import { Access, GAS, LAYERS, PLACES, STEPS } from './access.js';
import { held } from './arm-panel.js';
import { INSIDE } from './field-view.js';
import { askHint, markButtons, ring, showAnswer, showFinish, showSteps } from './phase-panel.js';
import { sound } from './sound.js';
import { HELPER, PORTS, TABLE, lift, tableTilt } from './theatre-layout.js';

const $ = (id) => document.getElementById(id);
const NAVEL = PORTS.ECM;
const PORT_AT = { camera: PORTS.ECM, hook: PORTS.PSM1, maryland: PORTS.PSM2, helper: HELPER };
const ARM = { endoscope: 'ECM', hook: 'PSM1', maryland: 'PSM2' };
const UP = new Vector3(0, 1, 0);
const TOOLS = [
  ['check', 'Check patient'], ['pause', 'Pause and look'], ['knife', 'Knife'], ['retractors', 'Retractors'], ['port', 'Port'], ['gas', 'Gas'],
  ['camera', 'Camera, by hand'], ['tilt', 'Tilt table'], ['dock', 'Dock robot'], ['endoscope', 'Endoscope'], ['hook', 'Hook'], ['maryland', 'Maryland'],
];
const DIRECT = ['check', 'pause', 'dock']; // these act at once, without a place

const paint = (color, roughness = 0.4, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.65 });
const steel = paint('#c3c9cc', 0.28, 0.9);
const blue = paint('#3f7fae');
const dark = paint('#23282c', 0.6);

function solid(geometry, material, y = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.y = y;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
const rod = (radius, length, material, y) => solid(new CylinderGeometry(radius, radius, length, 20), material, y);

/** A port: a tube through the wall with a funnel on top. The origin is where it passes the skin. */
function makePort(wide) {
  const r = wide ? 0.006 : 0.0045;
  const shape = [[r * 0.8, -0.045], [r, -0.045], [r, 0.012], [r * 2.1, 0.018], [r * 2.5, 0.034], [r * 2.5, 0.046], [r * 1.2, 0.046], [r * 0.8, 0.02], [r * 0.8, -0.045]];
  const port = new Group().add(solid(new LatheGeometry(shape.map((p) => new Vector2(...p)), 28), wide ? blue : steel));
  if (wide) port.add(rod(0.0022, 0.03, blue, 0.036).rotateZ(1.2).translateX(0.012)); // the gas tap
  port.traverse((o) => o.layers.enable(INSIDE));
  return port;
}

/** What the hand holds. The origin is the working end, and the tool points down. */
function makeTool(name) {
  const tool = new Group();
  if (name === 'knife') tool.add(solid(new BoxGeometry(0.0006, 0.022, 0.006), steel, 0.011), solid(new BoxGeometry(0.003, 0.12, 0.007), steel, 0.08));
  if (name === 'retractors') {
    for (const s of [-1, 1]) {
      // A flat blade in the cut, and a handle that leads up and away from it.
      const blade = solid(new BoxGeometry(0.0014, 0.03, 0.009), steel, -0.008).translateX(s * 0.0065);
      const way = new Vector3(s, 0.45, 0).normalize();
      const handle = solid(new BoxGeometry(0.009, 0.12, 0.0022), steel);
      handle.quaternion.setFromUnitVectors(UP, way);
      handle.position.set(s * 0.0065, 0.006, 0).addScaledVector(way, 0.058);
      tool.add(blade, handle);
    }
  }
  if (name === 'port') tool.add(makePort(false).translateY(0.045));
  if (name === 'camera' || name === 'endoscope') tool.add(rod(0.005, 0.3, steel, 0.15), rod(0.012, 0.03, dark, 0.31), rod(0.019, 0.08, paint('#d7dcde'), 0.365), rod(0.0195, 0.008, blue, 0.35));
  if (name === 'hook' || name === 'maryland') tool.add(rod(0.0042, 0.36, dark, 0.19), rod(0.002, 0.014, steel, 0.006), solid(new BoxGeometry(0.05, 0.09, 0.03), blue, 0.41));
  return tool;
}

/** The hand steps at the operating table: draws them, and turns the learner's moves into calls on the rules in access.js. */
export class TableView {
  access = new Access();
  tool = null;
  close = 0; // 1 is leaning in over the navel, for the cut
  aim = new Vector2(0, 0); // where the hand points in the picture, -1 to 1
  #running = []; // movements that are still going
  #wounds = [];

  /** onSkip and onLeave are called by the buttons. */
  constructor({ room, field, docking, moveCables, canvas, onLeave }) {
    Object.assign(this, { room, field, docking, moveCables, canvas });
    this.camera = new PerspectiveCamera(32, 1, 0.05, 30);
    this.#view(0);
    this.root = new Group(); // everything in it is placed on the level table, and tilts with it
    this.root.matrixAutoUpdate = false;
    this.lean = { head: 0, side: 0 };
    this.level = new Matrix4(); // takes a place on the tilted table back to the level one
    this.ray = new Raycaster();
    this.skin = [];
    room.root.traverse((o) => { if (o.userData.kind === 'patientSkin') this.skin.push(o); });
    this.gas = 0;
    room.setGas(0);

    this.ports = {};
    for (const [name, at] of Object.entries(PORT_AT)) {
      const port = makePort(name === 'camera');
      port.position.copy(at);
      if (name !== 'camera') port.quaternion.setFromUnitVectors(UP, this.#wayOut(at));
      port.visible = false;
      this.ports[name] = port;
      this.root.add(port);
    }
    this.grasper = new Group().add(rod(0.0025, 0.3, steel, 0.07), solid(new TorusGeometry(0.014, 0.003, 10, 24), dark, 0.235), solid(new TorusGeometry(0.014, 0.003, 10, 24), dark, 0.265));
    this.grasper.visible = false;
    this.ports.helper.add(this.grasper);

    this.handScope = makeTool('camera');
    this.handScope.visible = false;
    this.root.add(this.handScope);
    this.opening = this.#makeOpening();
    this.marks = this.#makeMarks();
    this.root.add(this.opening, this.marks);
    this.tools = Object.fromEntries(TOOLS.filter(([id]) => !DIRECT.includes(id) && id !== 'gas' && id !== 'tilt').map(([id]) => [id, makeTool(id)]));
    this.spot = new Mesh(new TorusGeometry(0.006, 0.0007, 8, 32).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#000', emissive: '#7fe3ee' }));
    this.hand = new Group().add(...Object.values(this.tools));
    this.hand.visible = this.spot.visible = false;
    this.root.add(this.hand, this.spot);
    // Rings on the docked ports, drawn over the arms that hide them.
    this.rings = new Group().add(...['camera', 'hook', 'maryland', 'helper'].map((name) => {
      const ring = new Mesh(new TorusGeometry(0.013, 0.0016, 8, 40).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: '#7fe3ee', depthTest: false, transparent: true, toneMapped: false }));
      ring.position.copy(PORT_AT[name]).y += 0.012;
      ring.renderOrder = 10;
      return ring;
    }));
    this.rings.visible = false;
    this.root.add(this.rings);

    docking.place(0);
    for (const name of Object.values(ARM)) docking.insert(name, null);
    this.#buildPanel(onLeave);
    this.#listen();
  }

  show(open) {
    this.open = open;
    if (open) this.#sync();
    else {
      ring.hide();
      this.hand.visible = this.spot.visible = this.marks.visible = this.rings.visible = false;
    }
  }

  /** share: 0 is from his left side, bent over him. 1 is from his feet, clear of the docked arms. */
  #view(share = this.side) {
    this.side = share;
    this.camera.position.set(TABLE.x - 0.34, 1.76, 0.6).lerp(new Vector3(TABLE.x + 0.1, 1.75, -0.3), share);
    const goal = new Vector3(TABLE.x + 0.005, 0.9, 0.765).lerp(new Vector3(TABLE.x + 0.05, 0.97, 0.74), share);
    this.camera.lookAt(goal.lerp(new Vector3(NAVEL.x, 0.89, NAVEL.z), this.close));
    this.camera.fov = MathUtils.lerp(32, 11, this.close);
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------- the panel

  #buildPanel(onLeave) {
    for (const [id, name] of TOOLS) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name, value: id });
      button.onclick = () => this.pick(id);
      $('hand-tools').append(button);
    }
    $('pressure').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') $('start-gas').click(); };
    // A gamepad reaches buttons only, so the pressure needs them too. Three at a time: 12 is four presses.
    for (const [button, step] of [['less-gas', -3], ['more-gas', 3]]) $(button).onclick = () => { $('pressure').value = MathUtils.clamp(Number($('pressure').value) + step, 0, 30); };
    $('start-gas').onclick = () => {
      const pressure = MathUtils.clamp(Math.round(Number($('pressure').value) || 0), 0, 30);
      $('pressure').value = pressure;
      this.#tell(this.access.setGas(pressure));
      if (this.access.ports.camera && pressure) sound.play('gas');
      if (this.access.ports.camera) this.#run(4, (t, from = this.gas) => this.#fill(from + (Math.min(pressure / GAS.low, 1.1) - from) * t));
    };
    for (const button of $('tilt').querySelectorAll('button')) {
      button.onclick = () => {
        const { access, lean } = this;
        if (!access.docked) sound.play('motor');
        this.#tell(access.setTilt(button.name, button.value));
        const [from, to] = [lean[button.name], ['up', 'right'].includes(access.tilt[button.name]) ? 1 : -1];
        if (!access.docked) this.#run(3, (t) => { lean[button.name] = MathUtils.lerp(from, to, t); this.#tilt(); });
        for (const b of $('tilt').querySelectorAll('button')) b.setAttribute('aria-pressed', this.access.tilt[b.name] === b.value);
      };
    }
    $('ask').onclick = () => {
      const next = this.access.next;
      const { text, show } = askHint(this.access);
      this.#say('note', text);
      this.#count();
      if (next) this.#mark(this.#toolFor(next));
      const place = show && this.#placeOf(next.id);
      if (place) ring.show(() => place);
    };
    $('skip').onclick = () => this.skip();
    $('step-back').onclick = onLeave;
    this.#say('note', 'What do you do first? Choose a tool.');
    this.#count();
  }

  #mark(tool) {
    markButtons();
    for (const b of $('hand-tools').children) b.classList.toggle('hinted', b.value === tool);
  }

  /** The tool a step needs now. Two steps use several, one after the other. */
  #toolFor({ id, tool }) {
    const { layer, inside } = this.access;
    if (id === 'opened' && layer) return 'retractors';
    return id === 'instruments' ? Object.keys(inside).find((n) => !inside[n]) : tool;
  }

  /** Where on the skin a step is done, or nothing when it has no place. */
  #placeOf(step) {
    const { access } = this;
    const name = {
      opened: 'camera', cameraPort: 'camera', looked: access.scope ? null : 'camera',
      ports: ['hook', 'maryland', 'helper'].find((n) => !access.ports[n]), instruments: { endoscope: 'camera', hook: 'hook', maryland: 'maryland' }[this.#toolFor({ id: 'instruments' })],
    }[step];
    if (!name) return null;
    const { x, z } = PORT_AT[name];
    return new Vector3(x, this.#skinAt(x, z) - (1 - this.gas) * lift(x, z), z).applyMatrix4(this.root.matrix);
  }

  #say(kind, text) { showAnswer($('answer'), { kind, text }); }

  #count() {
    const { access } = this;
    showSteps({ count: $('count'), list: $('done'), wrong: $('wrong') }, STEPS, access, this.skipped);
    if (access.next || this.finished) return;
    this.finished = true;
    $('ask').hidden = $('skip').hidden = true;
    showFinish($('finish'), this.skipped ? 'You skipped this phase. It counts as not done.' : 'Access is finished. Go to the surgeon console at the other end of the room.', access.mistakes);
  }

  pick(id) {
    this.#mark(null);
    ring.hide();
    sound.play('tool');
    if (DIRECT.includes(id)) {
      const result = this.access[id]();
      this.#tell(result);
      if (id === 'pause' && this.access.scope) this.#pointScope([0.03, 0.09], -0.2);
      return;
    }
    this.tool = id;
    for (const b of $('hand-tools').children) b.setAttribute('aria-pressed', b.value === id);
    for (const [name, model] of Object.entries(this.tools)) model.visible = name === id;
    $('gas').hidden = id !== 'gas';
    $('tilt').hidden = id !== 'tilt';
    this.#sync();
    if (id in this.tools) {
      this.#say('note', { knife: 'Hold {the button|Cross} and draw to cut.', retractors: '{Click|Aim and press Cross} in the cut to open one layer.', port: '{Click|Aim and press Cross} where the port goes in.', camera: '{Click|Aim and press Cross on} the port at the navel. After that, {click|press Cross} where to point it.' }[id] ?? '{Click|Aim and press Cross on} the port it belongs to.');
      this.canvas.focus({ preventScroll: true });
    } else this.#say('note', id === 'gas' ? 'Set the pressure with + or type it. Then press Start gas.' : 'Choose which end and which side of the table go up.');
  }

  // ------------------------------------------------------------- the hand

  #listen() {
    const { canvas } = this;
    const point = (e) => {
      const box = canvas.getBoundingClientRect();
      this.aim.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    };
    canvas.addEventListener('pointermove', (e) => { if (this.open) point(e); });
    canvas.addEventListener('pointerdown', (e) => { if (this.open && e.button === 0) { point(e); canvas.setPointerCapture(e.pointerId); this.press(); } });
    canvas.addEventListener('pointerup', (e) => { if (this.open && e.button === 0) { point(e); this.release(); } });
    addEventListener('keydown', (e) => { if (this.open && !e.repeat && e.target === canvas && [' ', 'Enter'].includes(e.key)) { e.preventDefault(); this.press(); } });
    addEventListener('keyup', (e) => { if (this.open && e.target === canvas && [' ', 'Enter'].includes(e.key)) this.release(); });
  }

  /** The place on the skin under the hand, on the level table, or null. */
  #touch() {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(this.aim, this.camera);
    this.ray.ray.applyMatrix4(this.level);
    let hit = this.ray.intersectObjects(this.skin, false)[0]?.point;
    if (hit && this.gas < 1) { // the drawn skin lies lower than the stored one
      this.ray.ray.origin.y += (1 - this.gas) * lift(hit.x, hit.z);
      hit = this.ray.intersectObjects(this.skin, false)[0]?.point;
      if (hit) hit.y -= (1 - this.gas) * lift(hit.x, hit.z);
    }
    return hit ?? null;
  }

  #from(at) { return [at.x - NAVEL.x, at.z - NAVEL.z]; }

  press() {
    if (!(this.tool in this.tools)) return;
    this.start = this.#touch();
    if (!this.start || this.tool === 'knife') return;
    const at = this.#from(this.start);
    const { access } = this;
    if (this.tool === 'retractors') {
      const { layer } = access;
      this.#tell(access.spread(at));
      if (access.layer > layer) sound.play('layer');
    } else if (this.tool === 'port') this.#tell(access.port(at));
    else if (this.tool === 'camera') {
      this.#tell(access.look(at));
      if (access.scope) this.#pointScope(access.scope);
    } else this.#tell(access.insert(this.tool, at));
  }

  release() {
    if (this.tool === 'knife' && this.start) {
      const end = this.#touch() ?? this.start;
      const result = this.access.knife(this.#from(this.start), this.#from(end));
      if (result.kind !== 'note') sound.play('cut');
      this.#tell(result, Math.atan2(end.x - this.start.x, end.z - this.start.z));
    }
    this.start = null;
  }

  // ------------------------------------------------------------- what follows from it

  #tell(result, turn = 0) {
    this.#say(result.kind, result.text);
    if (result.wound) this.#cut(result.wound, turn);
    if (result.critical) this.field.bleed(result.at);
    if (result.port) { this.#placePort(result.port); sound.play('port'); }
    if (result.dock) { this.#dock(); sound.play('dock'); }
    if (result.insert) { this.#insert(result.insert); sound.play('motor'); }
    this.#sync();
    this.#count();
  }

  #sync() {
    const { access } = this;
    this.opening.visible = access.layer > 0 && !access.ports.camera;
    if (access.cut) {
      const [x, z, length] = access.cut;
      this.opening.position.set(NAVEL.x + x, 0, NAVEL.z + z);
      const wide = [0, 0.08, 0.35, 0.45, 0.55][access.layer];
      this.opening.scale.set((length / 2) * wide, 1, length / 2);
      this.opening.children.forEach((layer, i) => { layer.visible = i < access.layer; });
    }
    this.marks.visible = this.tool === 'port' && access.ports.camera && !access.docked;
    this.handScope.visible = Boolean(access.scope);
    this.hand.visible = this.spot.visible = this.tool in this.tools && !access.inside[this.tool] && !(this.tool === 'camera' && access.scope);
    if (this.tool === 'camera' && access.scope) this.spot.visible = true;
    this.rings.visible = this.tool in ARM && access.docked && !access.inside[this.tool];
    $('inside').hidden = !this.seesInside;
  }

  get seesInside() { return Boolean(this.access.scope) || this.access.inside.endoscope; }

  #run(seconds, step) {
    const from = this.gas;
    this.#running.push({ time: 0, seconds, step: (t) => step(t, from) });
  }

  #fill(share) {
    this.gas = share;
    this.room.setGas(share);
    this.room.refreshShadows();
  }

  #tilt() {
    this.room.setTilt(tableTilt(this.lean.head, this.lean.side, this.root.matrix));
    this.root.matrixWorldNeedsUpdate = true;
    this.level.copy(this.root.matrix).invert();
    this.room.refreshShadows();
  }

  #placePort(name) {
    const port = this.ports[name];
    const at = PORT_AT[name];
    const out = new Vector3(0, 1, 0).applyQuaternion(port.quaternion);
    port.visible = true;
    this.#run(0.7, (t) => { port.position.copy(at).addScaledVector(out, 0.07 * (1 - t)); });
  }

  #pointScope([x, z], y = -0.03) {
    const eye = new Vector3(NAVEL.x, NAVEL.y - 0.075, NAVEL.z);
    const goal = new Vector3(NAVEL.x + x, NAVEL.y + y, NAVEL.z + z);
    const way = goal.clone().sub(eye).normalize();
    this.field.look(eye, goal);
    // The rod turns about the port, so outside it leans the other way.
    const lean = new Vector3(-way.x, 1.1, -way.z).normalize();
    this.handScope.position.copy(NAVEL).addScaledVector(lean, -0.06);
    this.handScope.quaternion.setFromUnitVectors(UP, lean);
  }

  #dock() {
    this.#run(5, (t) => {
      this.docking.place(t);
      this.#view(t);
      this.#armsMoved();
      if (t === 1) for (const name of ['camera', 'hook', 'maryland']) this.ports[name].visible = false; // the arms bring their own
    });
  }

  #insert(tool) {
    this.#run(2.5, (t) => {
      this.docking.insert(ARM[tool], t);
      this.#armsMoved();
      if (tool === 'endoscope') this.field.follow();
    });
    if (tool === 'endoscope') this.grasper.visible = true; // the assistant follows without being asked
  }

  #armsMoved() {
    this.moveCables();
    this.room.refreshShadows();
  }

  /** Finishes the phase without the learner, so that the robot can be used. */
  skip() {
    const { access } = this;
    this.skipped = true;
    access.checked = access.looked = access.docked = true;
    Object.assign(access, { layer: LAYERS.length, gas: GAS.low, scope: null, tilt: { head: 'up', side: 'right' } });
    for (const o of [access.ports, access.inside]) for (const name of Object.keys(o)) o[name] = true;
    this.#running = [];
    this.#fill(1);
    this.lean = { head: 1, side: 1 };
    this.#tilt();
    this.docking.place(1);
    this.#view(1);
    for (const name of Object.values(ARM)) this.docking.insert(name, 1);
    for (const [name, port] of Object.entries(this.ports)) { port.position.copy(PORT_AT[name]); port.visible = name === 'helper'; }
    this.grasper.visible = true;
    this.#armsMoved();
    this.field.follow();
    this.#say('note', 'The robot is ready.');
    this.#sync();
    this.#count();
  }

  // ------------------------------------------------------------- shapes on the skin

  /** Height of the filled skin at (x, z), and the way out of it. */
  #skinAt(x, z) {
    this.ray.set(new Vector3(x, 1.4, z), new Vector3(0, -1, 0));
    return this.ray.intersectObjects(this.skin, false)[0]?.point.y ?? NAVEL.y;
  }

  #wayOut({ x, z }) {
    const d = 0.01;
    return new Vector3(this.#skinAt(x - d, z) - this.#skinAt(x + d, z), 2 * d, this.#skinAt(x, z - d) - this.#skinAt(x, z + d)).normalize();
  }

  /** The opening at the navel, one ring for each layer. Lies along z with a length of 2. */
  #makeOpening() {
    const colors = ['#5e1411', '#a8741f', '#a5988c', '#120403'];
    const group = new Group();
    colors.forEach((color, i) => {
      const size = 1 - 0.17 * i;
      const layer = new Mesh(new CircleGeometry(size, 40).rotateX(-Math.PI / 2), paint(color, 0.35));
      layer.material.polygonOffset = true;
      layer.material.polygonOffsetFactor = -4 - 2 * i;
      layer.position.y = 0.0004 * i;
      layer.receiveShadow = true;
      group.add(layer);
    });
    group.visible = false;
    return group;
  }

  #cut([x, z, length], turn) {
    const cut = new Mesh(new CircleGeometry(1, 24).rotateX(-Math.PI / 2), paint('#7d1f1c', 0.3));
    cut.scale.set(0.0011, 1, length / 2);
    cut.rotation.y = turn;
    cut.position.set(NAVEL.x + x, 0, NAVEL.z + z);
    cut.material.polygonOffset = true;
    cut.material.polygonOffsetFactor = -4;
    this.#wounds.push(cut);
    this.root.add(cut);
  }

  /** Short pen lines on the skin where the other ports go. */
  #makeMarks() {
    const pen = paint('#3a2a6e', 0.8);
    const group = new Group();
    for (const [dx, dz] of [PLACES.hook, PLACES.maryland, PLACES.helper]) {
      const bar = (points) => group.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(points.map(([a, b]) => {
        const [x, z] = [NAVEL.x + dx + a, NAVEL.z + dz + b];
        return new Vector3(x, this.#skinAt(x, z) + 0.0003, z);
      })), 12, 0.0008, 6), pen));
      bar([[0, -0.018], [0, -0.006], [0, 0.006], [0, 0.018]]);
      bar([[-0.006, 0], [0, 0], [0.006, 0]]);
    }
    group.visible = false;
    return group;
  }

  // ------------------------------------------------------------- each frame

  /** pad: [right, down] of the gamepad's left stick. */
  update(dt, [right, down]) {
    const on = (k) => (held.has(k) ? 1 : 0);
    if (this.open && document.activeElement === this.canvas) {
      right += on('arrowright') - on('arrowleft');
      down += on('arrowdown') - on('arrowup');
    }
    this.aim.x = MathUtils.clamp(this.aim.x + right * 0.5 * dt, -1, 1);
    this.aim.y = MathUtils.clamp(this.aim.y - down * 0.7 * dt, -1, 1);
    const close = ['knife', 'retractors'].includes(this.tool) && !this.access.ports.camera ? 1 : 0;
    if (close !== this.close) {
      this.close = MathUtils.clamp(this.close + Math.sign(close - this.close) * dt * 1.6, 0, 1);
      this.#view();
    }
    for (const move of this.#running) {
      move.time += dt;
      const t = Math.min(1, move.time / move.seconds);
      move.step(t * t * (3 - 2 * t));
    }
    this.#running = this.#running.filter((m) => m.time < m.seconds);
    // Whatever lies on the skin rises with it.
    for (const thing of [this.opening, ...this.#wounds]) {
      const { x, z } = thing.position;
      thing.userData.height ??= {};
      const key = `${x.toFixed(4)},${z.toFixed(4)}`;
      thing.userData.height[key] ??= this.#skinAt(x, z);
      thing.position.y = thing.userData.height[key] - (1 - this.gas) * lift(x, z) + 0.001;
    }
    for (const [name, port] of Object.entries(this.ports)) if (name === 'camera' && !this.#running.length) port.position.y = NAVEL.y - (1 - this.gas) * lift(NAVEL.x, NAVEL.z);
    if (this.open && this.spot.visible) {
      const at = this.#touch();
      this.hand.visible = Boolean(at) && !(this.tool === 'camera' && this.access.scope);
      if (at) {
        this.spot.position.copy(at).y += 0.002;
        this.hand.position.copy(at).y += this.start && this.tool === 'knife' ? 0 : 0.012;
        this.hand.rotation.set(0, 0, this.tool === 'retractors' ? 0 : 0.3); // leaning back towards the hand
      }
    }
  }

  render(renderer, scene, width, height) {
    this.field.paint(renderer, scene, this.camera);
    if (!this.seesInside) return;
    // The camera's picture, in the corner.
    const w = Math.round(Math.min(440, width * 0.42));
    const h = Math.round((w * 304) / 512);
    renderer.setScissorTest(true);
    renderer.setScissor(width - w - 16, height - h - 16, w, h);
    renderer.setViewport(width - w - 16, height - h - 16, w, h);
    this.field.render(renderer, scene, this.field.small);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    $('inside').style.width = `${w}px`;
    $('inside').style.height = `${h}px`;
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
