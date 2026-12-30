// Films the three lab tasks for the promo video, picture by picture. Runs inside wire.html, chips.html or gears.html on the dev server, after "Start the task":
//   const film = await import('/promo/film-lab.js'); await film.record('wire')
// It poses the arms by script. Every picture goes to window.save(name, jpeg as base64), given by the script that opens the page.
import { MathUtils, PerspectiveCamera, Quaternion, SpotLight, Vector3 } from 'three';
import { LOOKS, Picture } from '../src/picture.js';

const [W, H] = [1920, 1080];
const vec = (a) => new Vector3(...a);
const ease = (t) => MathUtils.smootherstep(t, 0, 1);
const span = (i, from, to) => MathUtils.clamp((i - from) / (to - from), 0, 1);
const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
const paper = canvas.getContext('2d');
const eye = new PerspectiveCamera(30, W / H, 0.01, 12);
const picture = new Picture();
let L;
let rim;

/** dark: only a rim light and a little of the lamps, for the opening of the film. */
function light(dark) {
  L.scene.traverse((o) => { if (o.isSpotLight && o !== rim) o.intensity = (o.userData.full ??= o.intensity) * (dark ? 0.05 : 1.15); });
  L.scene.environmentIntensity = dark ? 0.05 : 0.5;
  rim.intensity = dark ? 9 : 3;
}
function look([from, at], [to, at2], k, fov, soft, focus) {
  eye.position.copy(vec(from).lerp(vec(to), k));
  eye.fov = fov;
  eye.lookAt(vec(at).lerp(vec(at2), k));
  eye.updateProjectionMatrix();
  Object.assign(LOOKS.bench, { focus: focus ? eye.position.distanceTo(focus) : eye.position.distanceTo(vec(at).lerp(vec(at2), k)), soft });
}

// ---------------------------------------------------------------- wire
const wire = {
  start() { this.line = L.task.wire; this.at = this.line.points.findIndex((_, i) => this.line.s(i) >= 0.002); this.first = L.start.turn.clone(); this.zero = this.way(this.at); },
  way(n) { const p = this.line.points; return p[Math.min(p.length - 1, n + 8)].clone().sub(p[Math.max(0, n - 8)]).normalize(); },
  /** The ring at s metres along the wire, square to it. */
  ring(s) {
    const n = Math.min(this.line.points.length - 9, Math.max(9, this.line.points.findIndex((_, i) => this.line.s(i) >= s)));
    const turn = new Quaternion().setFromUnitVectors(this.zero, this.way(n)).multiply(this.first);
    if (!L.robot.reach(L.tool, this.line.points[n], turn, L.joints, L.rest)) throw new Error(`The ring cannot reach ${s}`);
    L.view.update(false);
    return this.line.points[n];
  },
  shots: {
    'wire-dark': { frames: 124, dark: true, draw(i) { const p = wire.ring(MathUtils.lerp(0.045, 0.082, i / 124)); look([[0.68, 0.262, 0.12], p.toArray()], [[0.66, 0.243, 0.05], p.toArray()], i / 124, 22, 2.5, p); } },
    'wire-hero': { frames: 36, draw(i) { const p = wire.ring(0.1 + 0.012 * i / 36); look([[0.86, 0.29, 0.2], [0.48, 0.25, 0]], [[0.78, 0.27, 0.14], [0.49, 0.245, 0]], i / 36, 34, 1.2, p); } },
    'wire-run': { frames: 60, draw(i) { const p = wire.ring(MathUtils.lerp(0.03, 0.19, ease(i / 60))); const q = p.toArray(); look([[q[0] + 0.23, q[1] + 0.05, q[2] + 0.1], q], [[q[0] + 0.23, q[1] + 0.05, q[2] - 0.08], q], i / 60, 30, 2, p); } },
  },
};

// ---------------------------------------------------------------- chips
const chips = {
  start() {
    this.turn = L.start.turn;
    const at = L.task.chips[0].position.clone().add(vec([0, 0.0012, 0]));
    for (let i = 0; i < 900 && !L.task.held; i++) L.task.close(0.001, at, this.turn);
    if (!L.task.held) throw new Error('The chip is not held');
    L.grip(0, 0, at, this.turn);
  },
  hold(at) {
    if (!L.robot.reach(L.tool, at, this.turn, L.joints)) throw new Error('Out of reach');
    L.task.carry(at, this.turn);
    L.view.update();
  },
  shots: {
    'chips-hero': { frames: 36, draw(i) { chips.hold(vec([0.35, 0.03, -0.052])); look([[0.66, 0.15, 0.06], [0.33, 0.06, -0.04]], [[0.6, 0.12, 0.0], [0.33, 0.052, -0.045]], i / 36, 32, 1.2, vec([0.35, 0.03, -0.05])); } },
    'chips-set': {
      frames: 60,
      draw(i) {
        const down = 0.0136 + 0.0012;
        if (!this.off) chips.hold(vec([0.35, MathUtils.lerp(0.034, down, ease(span(i, 0, 32))), -0.052]));
        if (i > 34 && i < 44) { this.off = true; L.task.close(-0.02, vec([0.35, down, -0.052]), chips.turn); L.grip(0, 0, null, null); L.task.update(1 / 30); L.view.update(); }
        if (i >= 44) { L.robot.reach(L.tool, vec([0.35, down + 0.05 * ease(span(i, 44, 64)), -0.052]), chips.turn, L.joints); L.view.update(); }
        look([[0.475, 0.065, 0.0], [0.35, 0.021, -0.052]], [[0.455, 0.05, -0.06], [0.35, 0.018, -0.052]], i / 60, 26, 1.6);
      },
    },
  },
};

// ---------------------------------------------------------------- gears
const gears = {
  start() {
    const { task, arms, robot } = L;
    const reach = (side, at) => { if (!robot.travel(arms[side].tool, at, arms[side].start.turn, arms[side].joints, arms[side].rest)) throw new Error('Out of reach'); };
    const p = task.pin(0);
    task.wheels[0].position.set(p.x, 0.0095, p.z);
    task.wheels[0].on = task.wheels[0].seated = true;
    task.active = 'left';
    const tab = vec([0.34, 0.0135, 0.095]);
    for (let i = 0; i < 300 && !task.hands.left.tab; i++) task.close(0.0001, tab, arms.left.start.turn);
    reach('left', tab);
    task.active = 'right';
    const b = task.wheels[1].position.clone().add(vec([0, 0.0042, 0]));
    for (let i = 0; i < 300 && !task.hands.right.held; i++) task.close(0.0001, b, arms.right.start.turn);
    if (!task.hands.left.tab || !task.hands.right.held) throw new Error('The hands are empty');
    reach('right', this.over(0.03));
    this.up = b.y - task.wheels[1].position.y;
  },
  over(h) { const p = L.task.pin(1); return vec([p.x, 0.0095 + 0.0042 + h, p.z]); },
  hold(h) {
    const { arms, robot, task } = L;
    const [at, a] = [this.over(h), arms.right];
    if (!robot.reach(a.tool, at, a.start.turn, a.joints, a.rest)) throw new Error('Out of reach');
    task.carry(at, a.start.turn);
    L.grip(0, 0, at, a.start.turn);
    L.view.update();
  },
  shots: {
    'gears-dark': { frames: 106, dark: true, draw(i) { gears.hold(MathUtils.lerp(0.06, 0.025, ease(i / 106))); look([[1.1, 0.3, 0.36], [0.2, 0.2, 0]], [[1.0, 0.24, 0.12], [0.2, 0.18, 0]], i / 106, 34, 0.6); } },
    'gears-hero': { frames: 36, draw(i) { gears.hold(0.016); look([[0.66, 0.17, 0.1], [0.32, 0.055, 0.02]], [[0.6, 0.14, 0.05], [0.33, 0.045, 0.012]], i / 36, 32, 1.2); } },
    'gears-set': { frames: 60, draw(i) { gears.hold(MathUtils.lerp(0.02, 0.0002, ease(span(i, 0, 40)))); look([[0.46, 0.075, 0.05], [0.342, 0.022, 0]], [[0.445, 0.06, 0.0], [0.342, 0.016, 0]], i / 60, 26, 1.6); } },
    'gears-run': {
      frames: 60,
      start() {
        const { task, arms, robot } = L;
        Object.assign(task.hands.right, { held: null });
        task.wheels.forEach((w, n) => { const p = task.pin(n); w.position.set(p.x, 0.0095, p.z); w.tilt.identity(); w.on = w.seated = true; });
        const a = arms.right;
        robot.travel(a.tool, vec([0.32, 0.12, -0.16]), a.start.turn, a.joints, a.rest);
      },
      draw(i) { L.task.spin(L.task.wheels[0], L.task.wheels[0].angle + 0.012); L.view.update(); look([[0.405, 0.05, 0.045], [0.342, 0.014, 0]], [[0.4, 0.042, 0.0], [0.341, 0.014, 0]], i / 60, 24, 1.4); },
    },
  },
};

const FILMS = { wire, chips, gears };

/** only: names of shots, or all. every: save only each n-th picture, for a quick look. */
export async function record(name, only = null, every = 1) {
  L = window.lab;
  L.renderer.setAnimationLoop(null);
  L.renderer.setPixelRatio(1);
  L.renderer.setSize(W, H, false);
  rim = new SpotLight('#bfe6ff', 0, 0, 0.5, 0.8);
  rim.position.set(-0.5, 0.75, -0.75);
  rim.target.position.set(0.35, 0.1, 0);
  L.scene.add(rim, rim.target);
  const film = FILMS[name];
  film.start();
  for (const [id, shot] of Object.entries(film.shots)) {
    if (only && !only.includes(id)) continue;
    light(shot.dark);
    shot.start?.();
    for (let i = 0; i < shot.frames; i++) {
      shot.draw(i);
      if (i % every) continue;
      L.robot.root.visible = true;
      L.renderer.shadowMap.needsUpdate = true;
      picture.draw(L.renderer, eye, () => L.renderer.render(L.scene, eye), 'bench');
      paper.drawImage(L.renderer.domElement, 0, 0, W, H);
      await window.save(`${id}_${String(i).padStart(4, '0')}`, canvas.toDataURL('image/jpeg', 0.94).split(',')[1]);
    }
  }
}
