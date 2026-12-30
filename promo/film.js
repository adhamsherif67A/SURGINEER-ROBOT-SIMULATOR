// Films the simulator for the promo video, picture by picture. Runs inside theatre.html on the dev server:
//   const film = await import('/promo/film.js'); await film.setup(); await film.record(film.SHOTS)
// Every picture is sent to a small local receiver, which saves it. Nothing leaves this computer.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

const FPS = 30;
const [W, H] = [1920, 1080];
const RECEIVER = 'http://127.0.0.1:4181/Photos/';
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const ease = (t) => MathUtils.smootherstep(t, 0, 1);
const span = (i, from, to) => MathUtils.clamp((i - from) / (to - from), 0, 1);

let t;
let shotCamera;
const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
const paper = canvas.getContext('2d', { willReadFrequently: true });
export const points = {}; // where the labelled spots are in the picture, for the captions

export async function setup() {
  t = window.theatre;
  $('enter').click();
  await wait(1200);
  $('skip').click();
  $('inside').hidden = true;
  await wait(500);
  t.renderer.setAnimationLoop(null);
  t.renderer.setPixelRatio(1);
  t.renderer.setSize(W, H, false);
  t.field.resize(W / H);
  t.table.rings.visible = t.table.spot.visible = t.table.hand.visible = false;
  shotCamera = new PerspectiveCamera(40, W / H, 0.05, 30);
}

function look(from, to, fov) {
  shotCamera.position.copy(from);
  shotCamera.lookAt(to);
  shotCamera.fov = fov;
  shotCamera.updateProjectionMatrix();
}

function room(exposure = 1.3) {
  t.renderer.toneMappingExposure = exposure;
  t.field.paint(t.renderer, t.room.scene, shotCamera);
}

const onScreen = (at, camera) => {
  const p = at.clone().project(camera);
  return [Math.round((p.x + 1) * W / 2), Math.round((1 - p.y) * H / 2)];
};

// ---------------------------------------------------------------- the shots

const path = (points, k) => {
  const n = points.length - 1;
  const i = Math.min(n - 1, Math.floor(k * n));
  return points[i].clone().lerp(points[i + 1], k * n - i);
};

/** Through the door towards the table, while the lamps go down. */
const roomShot = {
  frames: 181,
  start() { t.table.docking.place(1); for (const n of ['ECM', 'PSM1', 'PSM2']) t.table.docking.insert(n, 1); moved(); },
  draw(i) {
    const k = ease(i / 200) * 0.9 + 0.1 * (i / 181);
    look(new Vector3(1.75, 2.25, -4.1).lerp(new Vector3(0.75, 1.95, -1.35), k), new Vector3(-0.35, 1.25, 0.2).lerp(new Vector3(0.0, 1.2, 1.0), k), 52);
    t.room.setDim(ease(span(i, 55, 125)));
    room();
  },
};

const moved = () => { t.cart.root.updateMatrixWorld(true); t.table.moveCables(); t.room.refreshShadows(); };

/** The arms come down over the patient and the instruments go in. */
const accessShot = {
  frames: 181,
  start() { t.room.setDim(0.45); },
  draw(i) {
    t.table.docking.place(ease(span(i, 4, 122)));
    for (const [n, from] of [['ECM', 104], ['PSM1', 112], ['PSM2', 120]]) t.table.docking.insert(n, i < from ? null : span(i, from, from + 40));
    moved();
    const k = ease(i / 181);
    look(new Vector3(-1.75, 1.75, -0.75).lerp(new Vector3(-1.2, 1.55, -0.55), k), new Vector3(0.0, 1.2, 0.85).lerp(new Vector3(-0.12, 1.05, 0.75), k), 42);
    room(1.0);
  },
};

/** One arm alone, moving joint by joint. */
const robotShot = {
  frames: 237,
  start() {
    this.b = t.briefing;
    this.rest = Object.fromEntries(['yaw', 'pitch', 'insertion', 'roll', 'wrist_pitch', 'wrist_yaw', 'jaw'].map((j) => [j, this.b.arm.get(j)]));
    points.robot = [];
  },
  draw(i) {
    const { b, rest } = this;
    const swing = (from, to, size) => size * Math.sin(Math.PI * 2 * span(i, from, to)) * Math.sin(Math.PI * span(i, from, to));
    b.arm.set('yaw', rest.yaw + swing(10, 110, 0.5));
    b.arm.set('pitch', rest.pitch + swing(55, 150, 0.42));
    b.arm.set('insertion', rest.insertion + swing(95, 190, 0.06));
    b.arm.set('roll', rest.roll + swing(120, 230, 1.6));
    b.arm.set('wrist_pitch', rest.wrist_pitch + swing(130, 237, 0.7));
    b.scene.updateMatrixWorld(true);
    const middle = b.box.getCenter(new Vector3());
    const way = b.from.clone().applyAxisAngle(new Vector3(0, 1, 0), MathUtils.lerp(-0.45, 0.4, i / 237));
    look(middle.clone().addScaledVector(way, MathUtils.lerp(2.35, 2.1, ease(i / 237))), middle, 28);
    shotCamera.updateMatrixWorld();
    t.renderer.toneMappingExposure = 1.3;
    t.field.paint(t.renderer, b.scene, shotCamera, 'robot');
    points.robot.push(Object.fromEntries(b.labels.map((l) => [l.id, onScreen(l.anchor.object.localToWorld(l.anchor.at.clone()), shotCamera)])));
  },
};

// ---------------------------------------------------------------- inside the patient

const inside = () => t.exposure.anatomy;
function organs(dt = 1 / FPS) {
  t.exposure.update(dt, [0, 0]);
  t.field.draw(t.renderer, t.room.scene);
}
/** Moves the Maryland a part of the way there, smoothly between two pictures of the shot. */
function pull(state, i, from, to, way) {
  const arm = t.cart.arms.PSM2;
  if (i < from || i > to) return;
  if (i === from) state.at = arm.tipPosition();
  const step = state.at.clone().addScaledVector(way(), ease(span(i, from, to))).sub(arm.tipPosition());
  t.exposure.guard(arm, () => { arm.moveTip(step); return true; });
}

/** The assistant lifts, the learner grips the neck and opens the triangle. Then, in the same take, pulls too hard. */
const exposureShot = {
  frames: 332,
  start() {
    t.renderer.toneMappingExposure = 1.3;
    t.table.docking.place(1);
    for (const n of ['ECM', 'PSM1', 'PSM2']) t.table.docking.insert(n, 1);
    moved();
    t.field.follow();
    t.pickArm('PSM2');
    t.cart.arms.PSM2.set('jaw', 0.5);
    for (let k = 0; k < 30; k++) t.exposure.update(1 / 60, [0, 0]);
    $('lift').click();
  },
  draw(i) {
    const speed = i < 72 ? 3 : 1; // the lift is shown faster than it is in the simulator
    for (let k = 1; k < speed; k++) t.exposure.update(1 / FPS, [0, 0]);
    const o = inside().organs;
    const arm = t.cart.arms.PSM2;
    const neck = () => o.neck.add(inside().root.position);
    pull(this, i, 58, 78, () => (this.a ??= neck().add(new Vector3(0.012, 0.018, -0.028)).sub(this.at)));
    pull(this, i, 79, 94, () => (this.b ??= neck().add(new Vector3(0.001, 0.004, -0.004)).sub(this.at)));
    if (i >= 95 && i <= 101 && !o.tissue.grabs.learner) arm.set('jaw', MathUtils.lerp(0.5, 0.05, (i - 94) / 7));
    pull(this, i, 106, 142, () => new Vector3(0.013, -0.002, -0.009));
    pull(this, i, 195, 251, () => new Vector3(0.026, -0.002, -0.022));
    if (o.torn && !points.torn) points.torn = i;
    organs();
  },
};

/** The five landmarks, one picture. Filmed on a freshly loaded page. */
const landmarkShot = {
  frames: 1,
  start() {
    t.renderer.toneMappingExposure = 1.3;
    $('skip-2').click();
    for (let k = 0; k < 240; k++) t.exposure.update(1 / 60, [0, 0]);
    inside().root.traverse((o) => { if (o.renderOrder === 5) o.visible = false; }); // the video draws its own line
    points.landmarks = Object.fromEntries(['sulcus', 'segment4', 'fissure', 'node', 'duodenum'].map((id) => [id, onScreen(inside().landmark(id).add(inside().root.position), t.field.camera)]));
  },
  draw() { organs(); },
};

export const SHOTS = { room: roomShot, access: accessShot, robot: robotShot, exposure: exposureShot };
export const LANDMARKS = { landmarks: landmarkShot };

async function send(name) {
  paper.drawImage(t.renderer.domElement, 0, 0, W, H);
  const text = atob(canvas.toDataURL('image/jpeg', 0.93).split(',')[1]);
  const reply = await fetch(`${RECEIVER}${name}.jpg`, { method: 'POST', body: Uint8Array.from(text, (c) => c.charCodeAt(0)) });
  if (!reply.ok) throw new Error(`The receiver answered ${reply.status}`);
}

/** Films every shot. every: save only each n-th picture, to look at a shot quickly. */
export async function record(shots, every = 1) {
  const status = window.filming = { done: false };
  try {
    for (const [name, shot] of Object.entries(shots)) {
      shot.start();
      for (let i = 0; i < shot.frames; i++) {
        shot.draw(i);
        Object.assign(status, { name, i });
        if (i % every === 0) await send(`${name}_${String(i).padStart(4, '0')}`);
      }
    }
  } catch (error) {
    status.error = String(error.stack);
  }
  status.done = true;
}
