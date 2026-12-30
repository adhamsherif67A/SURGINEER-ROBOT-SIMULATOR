// Films the simulator for the promo video, picture by picture. Runs inside theatre.html on the dev server:
//   const film = await import('/promo/film.js'); await film.setup(); await film.record(film.SHOTS)
// Every picture is sent to a small local receiver, which saves it. Nothing leaves this computer.
import { LOOKS } from '../src/picture.js';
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

/** A lens: what lies further away than the focus gets soft. Metres. soft 0 is all sharp. */
const lens = (look, focus, soft = 3) => Object.assign(LOOKS[look], { focus, soft });

// ---------------------------------------------------------------- the shots
// One beat of the music is 20 pictures. Each shot has 12 more, to blend into the next one.

const vec = (a) => new Vector3(...a);
/** A slow, steady camera move in the room. from, to: [place, looks at]. */
const glide = (frames, from, to, { fov, focus, soft, exposure = 1.1, dim, start, each }) => ({
  frames,
  start() { docked(); lens('room', focus, soft); t.room.setDim(dim); start?.(); },
  draw(i) {
    each?.(i);
    const k = MathUtils.lerp(i / frames, MathUtils.smoothstep(i / frames, 0, 1), 0.5);
    look(vec(from[0]).lerp(vec(to[0]), k), vec(from[1]).lerp(vec(to[1]), k), fov);
    room(exposure);
  },
});

const moved = () => { t.cart.root.updateMatrixWorld(true); t.table.moveCables(); t.room.refreshShadows(); };
function docked() {
  t.table.docking.place(1);
  for (const n of ['ECM', 'PSM1', 'PSM2']) t.table.docking.insert(n, 1);
  moved();
}

const machineShot = glide(132, [[-0.78, 1.62, -0.12], [-0.22, 1.34, 0.56]], [[-0.93, 1.36, 0.02], [-0.42, 1.09, 0.5]], { fov: 24, focus: 0.62, dim: 0.75 });
const monitorShot = glide(132, [[-0.62, 1.2, 1.5], [-1.38, 1.5, 1.74]], [[-0.82, 1.3, 1.6], [-1.42, 1.53, 1.74]], { fov: 34, focus: 0.65, exposure: 1.2, dim: 0.3 });
/** Through the room towards the table, while the lamps go down. */
const roomShot = glide(212, [[1.75, 2.1, -4.1], [-0.35, 1.25, 0.2]], [[0.95, 1.8, -1.9], [-0.05, 1.18, 0.9]], { fov: 46, focus: 3, soft: 0, exposure: 1.2, dim: 0, each: (i) => t.room.setDim(0.88 * ease(span(i, 50, 160))) });
/** The arms come down over the patient and the instruments go in. */
const accessShot = glide(212, [[-0.55, 1.62, -1.25], [-0.12, 1.2, 0.6]], [[-0.2, 1.5, -0.8], [-0.15, 1.14, 0.6]], {
  fov: 32, focus: 1.35, soft: 2.5, dim: 0.7,
  each(i) {
    t.table.docking.place(ease(span(i, 0, 140)));
    for (const [n, from] of [['ECM', 122], ['PSM1', 132], ['PSM2', 142]]) t.table.docking.insert(n, i < from ? null : span(i, from, from + 46));
    moved();
  },
});
const medicineShot = glide(112, [[0.38, 1.4, -0.06], [-0.08, 1.12, 0.46]], [[0.26, 1.33, -0.02], [-0.12, 1.08, 0.45]], { fov: 26, focus: 0.6, dim: 0.75 });
const wideShot = glide(172, [[-1.2, 1.5, -0.55], [-0.12, 1.12, 0.7]], [[-1.85, 1.8, -0.95], [-0.05, 1.2, 0.8]], { fov: 40, focus: 1.6, soft: 2, dim: 0.65 });

/** One arm alone, moving joint by joint. Its numbers in the video use the same movements: see MOVES in Promo.tsx. */
const swing = (i, [from, to, size]) => size * Math.sin(Math.PI * 2 * span(i, from, to)) * Math.sin(Math.PI * span(i, from, to));
const MOVES = { yaw: [10, 130, 0.42], pitch: [58, 178, 0.36], insertion: [106, 226, 0.05], roll: [154, 252, 1.4], wrist_pitch: [170, 252, 0.6] };
const arm = {
  start() {
    this.b = t.briefing;
    this.rest ??= Object.fromEntries(Object.keys(MOVES).map((j) => [j, this.b.arm.get(j)]));
    t.renderer.toneMappingExposure = 1.3;
  },
  pose(i, moves) {
    for (const j of Object.keys(MOVES)) this.b.arm.set(j, this.rest[j] + (moves[j] ? swing(i, moves[j]) : 0));
    this.b.scene.updateMatrixWorld(true);
  },
  spot(id) { const { object, at } = this.b.labels.find((l) => l.id === id).anchor; return object.localToWorld(at.clone()); },
  paint() { shotCamera.updateMatrixWorld(); t.field.paint(t.renderer, this.b.scene, shotCamera, 'robot'); },
};
const robotShot = {
  frames: 252,
  start() { arm.start(); lens('robot', 2, 0); points.robot = []; arm.pose(0, {}); this.middle = arm.b.box.getCenter(new Vector3()); },
  draw(i) {
    arm.pose(i, MOVES);
    const way = arm.b.from.clone().applyAxisAngle(new Vector3(0, 1, 0), MathUtils.lerp(-0.42, 0.3, i / 252));
    look(this.middle.clone().addScaledVector(way, MathUtils.lerp(2.3, 2.05, i / 252)), this.middle, 28);
    arm.paint();
    points.robot.push(Object.fromEntries(arm.b.labels.map((l) => [l.id, onScreen(arm.spot(l.id), shotCamera)])));
  },
};
/** Along one arm, close. */
const armClose = (frames, moves, id, from, to, focus) => ({
  frames,
  start() { arm.start(); lens('robot', focus, 3.5); arm.pose(0, {}); this.at = arm.spot(id); },
  draw(i) { arm.pose(i, moves); look(vec(from).lerp(vec(to), i / frames).add(this.at), this.at, 24); arm.paint(); },
});
const jointShot = armClose(172, { pitch: [-20, 230, 0.2], yaw: [0, 200, 0.1] }, 'pitch', [0.5, 0.1, 0.42], [0.22, 0.16, 0.56], 0.5);
const engineeringShot = armClose(112, { yaw: [-30, 160, 0.16] }, 'yaw', [-0.3, 0.2, 0.62], [-0.1, 0.12, 0.66], 0.55);

// ---------------------------------------------------------------- inside the patient

const inside = () => t.exposure.anatomy;
function organs(dt = 1 / FPS) {
  t.exposure.update(dt, [0, 0]);
  t.field.draw(t.renderer, t.room.scene);
}
/** Moves the Maryland a part of the way there, smoothly between two pictures of the shot. */
function pull(state, i, from, to, way) {
  const psm = t.cart.arms.PSM2;
  if (i < from || i > to) return;
  if (i === from) state.at = psm.tipPosition();
  const step = state.at.clone().addScaledVector(way(), ease(span(i, from, to))).sub(psm.tipPosition());
  t.exposure.guard(psm, () => { psm.moveTip(step); return true; });
}

/** The assistant lifts, the learner grips the neck and opens the triangle. Then, in the same take, pulls too hard. */
const exposureShot = {
  frames: 412,
  start() {
    t.renderer.toneMappingExposure = 1.3;
    docked();
    t.field.follow();
    t.pickArm('PSM2');
    t.cart.arms.PSM2.set('jaw', 0.5);
    for (let k = 0; k < 30; k++) t.exposure.update(1 / 60, [0, 0]);
    $('lift').click();
  },
  draw(i) {
    const speed = i < 108 ? 2 : 1; // the lift is shown faster than it is in the simulator
    for (let k = 1; k < speed; k++) t.exposure.update(1 / FPS, [0, 0]);
    const o = inside().organs;
    const psm = t.cart.arms.PSM2;
    const neck = () => o.neck.add(inside().root.position);
    pull(this, i, 84, 112, () => (this.a ??= neck().add(new Vector3(0.012, 0.018, -0.028)).sub(this.at)));
    pull(this, i, 113, 134, () => (this.b ??= neck().add(new Vector3(0.001, 0.004, -0.004)).sub(this.at)));
    if (i >= 135 && i <= 144 && !o.tissue.grabs.learner) psm.set('jaw', MathUtils.lerp(0.5, 0.05, (i - 134) / 10));
    pull(this, i, 152, 206, () => new Vector3(0.013, -0.002, -0.009));
    pull(this, i, 246, 316, () => new Vector3(0.026, -0.002, -0.022));
    if (o.torn && !points.torn) points.torn = i;
    const k = ease(span(i, 60, 270)); // the picture closes in on the triangle
    const w = MathUtils.lerp(W, W / 1.45, k);
    t.field.camera.setViewOffset(W, H, 0.44 * (W - w), 0.62 * (H - w * H / W), w, w * H / W);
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

export const SHOTS = {
  machine: machineShot, monitor: monitorShot, room: roomShot, access: accessShot, robot: robotShot, joint: jointShot,
  medicine: medicineShot, engineering: engineeringShot, wide: wideShot, exposure: exposureShot,
};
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
