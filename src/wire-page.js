import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gamepad, held } from './arm-panel.js';
import './audio-buttons.js';
import { LabRobot } from './lab-robot.js';
import specs from './lab-robots.json';
import { buildLab, reflectLab } from './lab-scene.js';
import { addGrain } from './load-robot.js';
import { showAnswer } from './phase-panel.js';
import { LOOKS, Picture } from './picture.js';
import { KEYS, readSpeeds } from './robot-input.js';
import { sound } from './sound.js';
import { fineRelief } from './tissue-look.js';
import { voice } from './voice.js';
import { WireTask } from './wire-task.js';
import { WireView } from './wire-view.js';

const $ = (id) => document.getElementById(id);
const JOINTS = [1, 2, 3, 4, 5, 6, 7].map((n) => `joint${n}`);
// Speeds chosen for comfort: metres and radians per second. The real arm can go much faster.
const [MOVE, TURN, JOINT, SLOW] = [0.04, 0.45, 0.08, 0.25];
const EASE = 0.09; // seconds to reach full speed
const STEER = { yaw: 'Left, right', pitch: 'Down, up', insertion: 'Nearer, away', wrist_yaw: 'Turn', wrist_pitch: 'Tilt', roll: 'Lean' };
const VIEWS = { near: [[1.12, 0.43, 0.07], [0.5, 0.195, 0.012]], whole: [[1.95, 0.72, 0.95], [0.22, 0.3, 0]] };

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  $('answer').textContent = 'This page needs WebGL, the 3D graphics feature of your browser, and it is not available. Try another browser, or turn on hardware acceleration in the browser settings.';
  throw error;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false; // drawn once for both pictures
renderer.toneMapping = THREE.ACESFilmicToneMapping;
$('view').append(renderer.domElement);
const canvas = renderer.domElement;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0a0f12');
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 12);
const eye = new THREE.PerspectiveCamera(34, 1.25, 0.02, 12); // looks through the ring along the wire
const orbit = new OrbitControls(camera, canvas);
Object.assign(orbit, { minDistance: 0.2, maxDistance: 2.4, maxPolarAngle: Math.PI * 0.55, enablePan: false, keys: {} });
const picture = new Picture();

const robot = new LabRobot('panda', specs.panda);
const task = new WireTask();
const view = new WireView(robot, task.wire);
const { tool } = view;
const rest = JOINTS.map((name) => robot.get(name));
const straight = tool.getWorldQuaternion(new THREE.Quaternion());
let start; // joint values with the ring on the first sleeve
let single = false;
let fine = true;
let ratio = Math.min(devicePixelRatio, 2);
let last = 0;
let slowFrames = 0;
let refused = 0;
const speed = Object.fromEntries(Object.keys(KEYS).map((name) => [name, 0]));

// ---------------------------------------------------------------- steering

const [place, turn, way, step, spin] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
const [UP, RIGHT, NEAR] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3()];

function readTool() {
  tool.updateWorldMatrix(true, false);
  place.setFromMatrixPosition(tool.matrixWorld);
  tool.getWorldQuaternion(turn);
  way.setFromMatrixColumn(tool.matrixWorld, 1).normalize();
}

/** Moves the arm by one small step. The wire holds the ring back, and the arm gives way. Returns the measurement, or null when the arm stays where it was. */
function moveArm(dt) {
  const before = JOINTS.map((name) => robot.get(name));
  readTool();
  if (single) {
    JOINTS.forEach((name, i) => robot.set(name, before[i] + speed[Object.keys(KEYS)[i]] * JOINT * dt));
    readTool();
  } else {
    camera.getWorldDirection(NEAR).negate().setY(0).normalize();
    RIGHT.crossVectors(UP, NEAR);
    place.addScaledVector(step.set(0, 0, 0).addScaledVector(RIGHT, speed.yaw).addScaledVector(UP, speed.pitch).addScaledVector(NEAR, -speed.insertion).clampLength(0, 1), MOVE * dt);
    for (const [axis, value] of [[UP, -speed.wrist_yaw], [NEAR, speed.wrist_pitch], [RIGHT, speed.roll]]) turn.premultiply(spin.setFromAxisAngle(axis, value * TURN * dt));
    way.set(0, 1, 0).applyQuaternion(turn);
  }
  const wished = step.copy(place);
  const m = task.settle(place, way);
  const free = single && place.distanceToSquared(wished) < 1e-14;
  const there = m && (free || robot.reach(tool, place, turn, JOINTS, single ? null : rest));
  const inTime = there && JOINTS.every((name, i) => Math.abs(robot.get(name) - before[i]) <= robot.joints[name].velocity * Math.max(dt, 1 / 60));
  if (inTime) return m;
  JOINTS.forEach((name, i) => robot.set(name, before[i]));
  return null;
}

function steer(dt) {
  const wish = readSpeeds(held, gamepad());
  const slow = held.has('shift') ? SLOW : 1;
  let fastest = 0;
  for (const name of Object.keys(speed)) {
    speed[name] += (wish[name] * slow - speed[name]) * Math.min(1, dt / EASE);
    if (Math.abs(speed[name]) < 0.002) speed[name] = 0;
    if (single || name !== 'jaw') fastest = Math.max(fastest, Math.abs(speed[name]));
  }
  let m = null;
  const moving = fastest > 0 && task.state !== 'done';
  if (moving) {
    const parts = Math.max(1, Math.ceil(dt * fastest / 0.012)); // steps of half a millimetre, so the ring cannot jump over the wire
    for (let i = 0; i < parts; i++) {
      const now = moveArm(dt / parts);
      if (!now) { refused += dt / parts; break; }
      refused = 0;
      m = now;
    }
  } else refused = 0;
  if (!m) { readTool(); m = task.measure(place, way); }
  const wasTouching = task.touching;
  const event = task.update(dt, m);
  if (wasTouching && !task.touching && !event) { $('answer').className = 'answer note'; $('answer').textContent = 'Free again. Follow the wire to the other end.'; }
  if (event === 'start') say('note', 'Time runs. Follow the wire to the black sleeve at the other end.');
  if (event === 'touch') { view.showMarks(task.marks); $('answer').className = 'answer mistake'; $('answer').textContent = 'Touch. Move the ring off the wire, then go on.'; }
  if (event === 'done') finish();
  $('stuck').hidden = !(moving && refused > 0.25);
  return { m, moving };
}

const say = (kind, text) => showAnswer($('answer'), { kind, text });
const seconds = (t) => `${t.toFixed(1)} s`;
const mm = (v) => `${v.toFixed(1)} mm`;

function finish() {
  const r = task.result();
  $('result').hidden = false;
  $('live').hidden = true;
  $('r-touches').textContent = r.touches;
  $('r-touching').textContent = seconds(r.touchTime);
  $('r-time').textContent = seconds(r.time);
  $('r-mean').textContent = mm(r.offMean);
  $('r-worst').textContent = mm(r.offWorst);
  say('good', `Finished with ${r.touches === 1 ? '1 touch' : `${r.touches} touches`} in ${Math.round(r.time)} seconds.`);
  $('answer').scrollIntoView({ block: 'nearest' });
}

function restart() {
  task.restart();
  JOINTS.forEach((name, i) => robot.set(name, start[i]));
  for (const name of Object.keys(speed)) speed[name] = 0;
  view.showMarks([]);
  $('result').hidden = true;
  $('live').hidden = false;
  say('note', 'Move the ring to the right, off the black sleeve. The time starts there. Do not touch the copper.');
}

// ---------------------------------------------------------------- the panel

const rows = {};
function setSingle(on) {
  single = on;
  $('joint').setAttribute('aria-pressed', on);
  $('tip').setAttribute('aria-pressed', !on);
  $('how').textContent = on
    ? 'Each pair of keys turns one joint of the arm. This is much harder.'
    : 'You steer the ring as you see it on screen. The computer works out all 7 joints.';
  const names = Object.keys(KEYS);
  const row = (label, name) => {
    const tr = document.createElement('tr');
    const keys = document.createElement('td');
    for (const key of name ? KEYS[name] : []) keys.append(Object.assign(document.createElement('kbd'), { textContent: key.toUpperCase() }), ' ');
    const value = document.createElement('td');
    tr.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: label }), keys, value);
    return { tr, value };
  };
  $('steer').replaceChildren(...(on ? [] : Object.entries(STEER).map(([name, label]) => row(label, name).tr)));
  $('joints').replaceChildren(...JOINTS.map((name, i) => (rows[name] = row(`Joint ${i + 1}`, on && names[i])).tr));
  $('angles').open = on;
}

function showValues(m) {
  $('touches').textContent = task.touches;
  $('time').textContent = seconds(task.time);
  $('off').textContent = m.s === null ? '-' : mm(1000 * m.off);
  $('along').textContent = `${Math.round(100 * Math.max(0, task.farthest) / task.wire.length)} %`;
  if ($('angles').open) JOINTS.forEach((name, i) => {
    const { value, lower, upper } = robot.joints[name];
    const atLimit = Math.min(value - lower, upper - value) < 1e-4;
    rows[name].value.textContent = `${THREE.MathUtils.radToDeg(value).toFixed(1)}°${atLimit ? ', limit' : ''}`;
    rows[name].tr.className = `${single && speed[Object.keys(KEYS)[i]] ? 'active' : ''} ${atLimit ? 'limit' : ''}`;
  });
}

function look(name) {
  camera.position.set(...VIEWS[name][0]);
  orbit.target.set(...VIEWS[name][1]);
  for (const id of Object.keys(VIEWS)) $(id).setAttribute('aria-pressed', id === name);
}
orbit.addEventListener('start', () => { for (const id of Object.keys(VIEWS)) $(id).setAttribute('aria-pressed', false); });

function setFine(on) {
  fine = fineRelief.value = on;
  $('fine').setAttribute('aria-pressed', on);
}

// ---------------------------------------------------------------- every frame

const box = { w: 0, h: 0 };
function draw() {
  renderer.shadowMap.needsUpdate = true;
  LOOKS.bench.focus = camera.position.distanceTo(orbit.target);
  const render = () => renderer.render(scene, camera);
  if (fine) picture.draw(renderer, camera, render, 'bench'); else render();
  // The small picture, from behind the ring along the wire.
  readTool();
  const ahead = way.z < 0 ? way : way.clone().negate();
  eye.position.copy(place).addScaledVector(ahead, -0.105).addScaledVector(UP, 0.05);
  eye.lookAt(place);
  const [x, y] = [canvas.clientWidth - box.w - 18, canvas.clientHeight - box.h - 18];
  renderer.setScissorTest(true);
  renderer.setScissor(x, y, box.w, box.h);
  renderer.setViewport(x, y, box.w, box.h);
  renderer.render(scene, eye);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
}

let toggled = false;
function frame(now) {
  const elapsed = last ? now - last : 0;
  last = now;
  const dt = Math.min(elapsed, 100) / 1000;
  const toggle = held.has('t') || Boolean(gamepad()?.buttons[3].pressed);
  if (toggle && !toggled) setSingle(!single);
  toggled = toggle;
  $('pad').textContent = gamepad() ? 'connected' : 'not connected';
  const { m, moving } = steer(dt);
  sound.update(dt, now / 1000, { moving, current: task.touching, burning: task.touching, patient: false });
  view.update(task.touching);
  showValues(m);
  orbit.update();
  draw();
  // shortcut: a slow computer first loses the fine graphics, then resolution, and never gets the resolution back. Add a full quality setting in step 10.
  if (!elapsed) return;
  slowFrames = elapsed > 28 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
  if (slowFrames > 40 && fine) { setFine(false); slowFrames = 0; }
  else if (slowFrames > 40 && ratio > 0.7) { ratio *= 0.8; slowFrames = 0; resize(); }
}

function resize() {
  const { clientWidth, clientHeight } = $('view');
  renderer.setPixelRatio(ratio);
  renderer.setSize(clientWidth, clientHeight);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
  box.w = Math.round(Math.min(300, clientWidth * 0.32));
  box.h = Math.round(box.w / eye.aspect);
  Object.assign($('eye').style, { width: `${box.w + 4}px`, height: `${box.h + 4}px` });
}

// ---------------------------------------------------------------- start

scene.add(buildLab());
reflectLab(renderer, scene);
try {
  const { scene: shapes } = await new GLTFLoader().loadAsync('./lab/panda.glb');
  const seen = new Set();
  shapes.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; seen.add(o.material); } });
  seen.forEach(addGrain);
  robot.attach(shapes);
} catch (error) {
  $('answer').textContent = 'The robot could not be loaded. Check your connection and reload the page.';
  throw error;
}
scene.add(robot.root, view.root);
const first = task.wire.points.findIndex((_, i) => task.wire.s(i) >= task.at);
for (let i = 0; i < 80; i++) { // again and again, until the arm leans to its rest pose as far as it can
  if (!robot.reach(tool, task.wire.points[first], straight, JOINTS, rest)) throw new Error('The start of the wire is out of reach');
}
start = JOINTS.map((name) => robot.get(name));

$('joint').onclick = () => setSingle(true);
$('tip').onclick = () => setSingle(false);
$('near').onclick = () => look('near');
$('whole').onclick = () => look('whole');
$('again').onclick = restart;
$('fine').onclick = () => {
  setFine(!fine);
  try { localStorage.setItem('fine-graphics', fine); } catch { /* storage is off: the choice lasts until the page is closed */ }
};
try { setFine(localStorage.getItem('fine-graphics') !== 'false'); } catch { /* storage is off */ }
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => { sound.start(); voice.ready = true; }, { once: true }); // browsers want a click or a key first
addEventListener('resize', resize);
setSingle(false);
look('near');
resize();
restart();
renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.lab = { robot, task, view, tool, camera, orbit, scene, renderer, held, speed, frame, steer, draw };
