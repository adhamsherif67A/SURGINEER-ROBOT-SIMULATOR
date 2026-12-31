import * as THREE from 'three';
import { ArmPanel, held } from './arm-panel.js';
import { gamepad, showBinds, step, write } from './device.js';
import { AnatomyView } from './anatomy-view.js';
import { clock, lastLine } from './attempts.js';
import { Briefing } from './briefing.js';
import { dressCart } from './cart-details.js';
import { DissectionView } from './dissection-view.js';
import { Docking } from './docking.js';
import { ExposureView } from './exposure-view.js';
import { FieldView } from './field-view.js';
import { loadRobot } from './load-robot.js';
import { PatientCart } from './patient-cart.js';
import { Room } from './room.js';
import { LIVE, drawScreen } from './room-screens.js';
import specs from './robot-joints.json';
import { Pace, watchGraphics } from './pace.js';
import { ring } from './phase-panel.js';
import { keyOf } from './robot-input.js';
import './audio-buttons.js';
import { sound } from './sound.js';
import { TableView } from './table-view.js';
import { BEDSIDE, BODY, CONSOLE, EYE_HEIGHT, START, TABLE, USE_REACH, dockCart } from './theatre-layout.js';
import { showReport } from './report.js';
import { LIMIT, scoreCase } from './score.js';
import { voice } from './voice.js';
import { walk } from './walk.js';

const $ = (id) => document.getElementById(id);
const WALK = 1.5; // metres per second
const briefing = new Briefing(); // the text can be read while the room loads
$('last-attempt').textContent = lastLine('surgery');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  $('status').textContent = 'This page needs WebGL, the 3D graphics feature of your browser, and it is not available. Try another browser, or turn on hardware acceleration in the browser settings.';
  throw error;
}
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
$('view').append(renderer.domElement);
const canvas = renderer.domElement;
watchGraphics(canvas);
let wanted = true;
try { wanted = localStorage.getItem('fine-graphics') !== 'false'; } catch { /* storage is off */ }
const pace = new Pace(Math.min(devicePixelRatio, 1.5), wanted);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0a0f12');
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 30);
camera.rotation.order = 'YXZ';
const me = { ...START, yaw: Math.atan2(START.x - TABLE.x, START.z - TABLE.z), pitch: -0.12 };

let room;
let cart;
let field;
let moveCables;
let panel;
let parts;
let anatomy;
let table;
let exposure;
let dissection;
let mode = 'intro'; // intro, walk, moving (between two others), robot, table
let dimGoal = 1;
let dimNow = 1;

// ---------------------------------------------------------------- looking around

canvas.addEventListener('pointerdown', () => { if (mode === 'walk') canvas.requestPointerLock?.()?.catch?.(() => {}); });
addEventListener('pointermove', (e) => {
  // Without pointer lock, dragging looks around.
  if (mode !== 'walk' || (document.pointerLockElement !== canvas && !(e.buttons & 1))) return;
  look(e.movementX * 0.0024, e.movementY * 0.0024);
});
function look(right, down) {
  me.yaw -= right;
  me.pitch = THREE.MathUtils.clamp(me.pitch - down, -1.35, 1.35);
}

// ---------------------------------------------------------------- the robot

const near = ([x, z]) => Math.hypot(me.x - x, me.z - z) < USE_REACH;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** A line of help in the room itself, read aloud too. */
function guide(text) {
  write($('guide'), text);
  $('guide').hidden = false;
  guideLeft = 9;
  voice.say('note', $('guide').textContent);
}
let guideLeft = 0;

async function useRobot() {
  mode = 'moving';
  document.exitPointerLock?.();
  $('prompt').hidden = true;
  dimGoal = 1;
  await wait(1300); // see the room dim first
  $('fade').style.opacity = 1;
  await wait(380);
  mode = 'robot';
  $('robot').hidden = false;
  voice.say('note', $('told').textContent);
  $('corner').hidden = true; // the side panel has its own
  resize();
  $('fade').style.opacity = 0;
}

async function useTable(open) {
  mode = 'moving';
  document.exitPointerLock?.();
  $('prompt').hidden = true;
  $('fade').style.opacity = 1;
  await wait(380);
  mode = open ? 'table' : 'walk';
  table.show(open);
  if (open) voice.say('note', $('answer').textContent);
  else if (table.finished) guide('Go to the surgeon console at the other end of the room, and press {E|Cross}.');
  $('table').hidden = !open;
  $('corner').hidden = open;
  $('inside').hidden = !open || !table.seesInside;
  resize();
  $('fade').style.opacity = 0;
  if (open) $('hand-tools').querySelector('button').focus();
}

/** E, or Cross on the gamepad, while walking. */
function use() {
  if (near(BEDSIDE)) useTable(true);
  else if (near(CONSOLE) && table.finished) useRobot();
}

async function leaveRobot() {
  mode = 'moving';
  exposure.setPointing(false);
  ring.hide();
  $('fade').style.opacity = 1;
  await wait(380);
  $('robot').hidden = true;
  $('corner').hidden = false;
  moveCables();
  room.refreshShadows(); // the arms have moved
  resize();
  $('fade').style.opacity = 0;
  mode = 'walk';
  dimGoal = 0;
}

const briefingOpen = () => !$('intro').hidden;

async function enterRoom() {
  if (mode !== 'intro') return;
  mode = 'moving';
  sound.start();
  voice.ready = true;
  canvas.requestPointerLock?.()?.catch?.(() => {});
  $('fade').style.opacity = 1;
  await wait(380);
  $('intro').hidden = $('stage').hidden = true;
  $('corner').hidden = false;
  $('fade').style.opacity = 0;
  mode = 'walk';
  guide('Walk to the patient, and press {E|Cross} to start.');
  dimGoal = 0;
}

/** Back from the room to the briefing. The case stays as it is. */
async function leaveRoom() {
  if (mode !== 'walk') return;
  mode = 'moving';
  document.exitPointerLock?.();
  $('fade').style.opacity = 1;
  await wait(380);
  for (const id of ['prompt', 'not-ready', 'guide', 'corner']) $(id).hidden = true;
  $('intro').hidden = false;
  $('tabs').querySelector('button').click();
  $('enter').textContent = 'Back to the operating room';
  if (spent !== null && !ended) $('status').textContent = 'Your case is still open, and its clock goes on.';
  dimGoal = 1;
  $('fade').style.opacity = 0;
  mode = 'intro';
  $('enter').focus({ preventScroll: true });
}
$('to-briefing').onclick = leaveRoom;
$('table-back').onclick = () => { if (mode === 'table') useTable(false); };
$('robot-back').onclick = () => { if (mode === 'robot') leaveRobot(); };
addEventListener('beforeunload', (e) => { if (spent !== null && !ended) e.preventDefault(); }); // the browser asks before an open case is lost

function pickArm(name) {
  panel.setArm(cart.arms[name]);
  $('left').setAttribute('aria-pressed', name === 'PSM2');
  $('right').setAttribute('aria-pressed', name === 'PSM1');
  $('scope').setAttribute('aria-pressed', name === 'ECM');
}

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('report').open) return;
  if (mode === 'walk' && keyOf(e) === 'e') use();
  if (mode === 'table' && e.key === 'Escape') useTable(false);
  if (mode !== 'robot') return;
  if (e.key === 'Escape') leaveRobot();
  if (keyOf(e) === '1') pickArm('PSM2');
  if (keyOf(e) === '2') pickArm('PSM1');
  if (keyOf(e) === '3') pickArm('ECM');
});

const wasDown = {};
function pressed(pad, i) { // true only in the frame a gamepad button goes down
  const now = Boolean(pad?.buttons[i]?.pressed);
  const fresh = now && !wasDown[i];
  wasDown[i] = now;
  return fresh;
}

// ---------------------------------------------------------------- each frame

const stick = (v = 0) => (Math.abs(v) < 0.14 ? 0 : v);
function move(dt, pad) {
  look(stick(pad?.axes[2]) * 2.2 * dt, stick(pad?.axes[3]) * 1.6 * dt);
  const on = (...keys) => (keys.some((k) => held.has(k)) ? 1 : 0);
  let right = on('d', 'arrowright') - on('a', 'arrowleft') + stick(pad?.axes[0]);
  let ahead = on('w', 'arrowup') - on('s', 'arrowdown') - stick(pad?.axes[1]);
  const size = Math.hypot(right, ahead);
  if (size === 0) return 0;
  const pace = (WALK * dt * (held.has('shift') || pad?.buttons[7].pressed ? 1.7 : 1)) / Math.max(1, size);
  right *= pace;
  ahead *= pace;
  const [sin, cos] = [Math.sin(me.yaw), Math.cos(me.yaw)];
  const [x, z] = [me.x, me.z];
  [me.x, me.z] = walk(me.x, me.z, right * cos - ahead * sin, -right * sin - ahead * cos, BODY, room.solids);
  return Math.hypot(me.x - x, me.z - z);
}

/** The left stick while it points at something. L1 makes it finer. */
const aim = (pad) => [0, 1].map((i) => stick(pad?.axes[i]) * (pad?.buttons[4].pressed ? 0.35 : 1));

const MOVE = [[['A', 'D'], 'L stick ↔', 'Left, right'], [['S', 'W'], 'L stick ↕', 'Down, up'], [['Q', 'E'], 'R stick ↕', 'Nearer, deeper']];
let shown;
/** Writes the keys that work now at the bottom of the picture. */
function binds() {
  const phase = $('robot').dataset.phase;
  const [maryland, hook] = [panel.arm === cart.arms.PSM2, panel.arm === cart.arms.PSM1];
  const now = [mode, phase, maryland, hook, panel.tipMode, exposure.pointing].join();
  if (now === shown) return;
  shown = now;
  const joints = [['A', 'D'], ['S', 'W'], ['Q', 'E'], ['J', 'L'], ['I', 'K'], ['Z', 'X']];
  showBinds({
    walk: [[['W', 'A', 'S', 'D'], 'L stick', 'Walk'], [['Mouse'], 'R stick', 'Look'], [['E'], '✕', 'Use, when close'], [['Shift'], 'R2', 'Faster'], [[], '○', 'Briefing']],
    table: [[['Mouse'], 'L stick', 'Aim'], [['Click'], '✕', 'Use the tool'], [[], 'D-pad, ✕', 'Choose a tool'], [[], 'L1', 'Aim finely'], [[], 'Options', 'Hint'], [['Esc'], '○', 'Leave']],
    robot: exposure.pointing ? [[['Mouse'], 'L stick', 'Point'], [['Click'], '✕', 'Choose']] : [
      ...(panel.tipMode ? MOVE : joints.map((keys, i) => [keys, ['L stick ↔', 'L stick ↕', 'R stick ↕', 'R stick ↔', 'R1 + R stick ↕', 'R1 + R stick ↔'][i], ['Yaw', 'Pitch', 'Insertion', 'Wrist yaw', 'Wrist pitch', 'Roll'][i]]).filter((_, i) => i < 3 || i === 5 || maryland || hook)),
      ...(maryland ? [[['O', 'P'], 'R2 L2', 'Close, open']] : []),
      ...(hook && phase === '3' ? [[['F'], 'R2', 'Current']] : []),
      [['Shift'], 'L1', 'Slowly'], [['1', '2', '3'], 'D-pad ← → ↑', 'Maryland, hook, camera'], [['T'], '△', panel.tipMode ? 'Single joints' : 'Tip control'],
      [[], 'D-pad ↓, ✕', 'Panel buttons'], [[], 'Options', 'Hint'], [['Esc'], '○', 'Leave'],
    ],
  }[mode] ?? [], mode === 'robot' && !exposure.pointing && !panel.tipMode && 'Single joints');
}

let spent = null; // seconds since the first movement, or null before it
let ended = false;
/** The clock of the case, and its end. */
function time(seconds, moved) {
  if (ended || (spent === null && !moved)) return;
  const late = spent > LIMIT;
  spent += seconds;
  $('clock').hidden = false;
  const text = `${clock(spent)} of ${clock(LIMIT)}`;
  if ($('clock').textContent !== text) $('clock').textContent = text;
  if (spent > LIMIT && !late) {
    $('clock').classList.add('late');
    voice.say('note', 'The 20 minutes are over. You can go on, but this case no longer passes.');
  }
  const rules = { access: table.access, exposure: exposure.exposure, dissection: dissection.dissection };
  if (!rules.dissection.finished) return;
  ended = true;
  showReport(scoreCase(rules, [table.skipped && 'access', exposure.skipped && 'exposure'], spent), dissection.saved);
}

let last;
let chosen = null; // the button of the robot's panel that the controller is on
let padHeld = false; // the gamepad's Cross was down in the last frame
let count = 0;
let prepared = false; // every shader is built. Before that, a slow frame says nothing about the computer
let stale = 60; // how many more times the room's screens draw the endoscope's picture. Nothing moves in it while the learner walks
export const stats = { fps: 0, frames: 0, time: 0 };
function frame(now) {
  let elapsed = last === undefined ? 0 : now - last;
  last = now;
  if (elapsed > 500) elapsed = 0; // the page was hidden or paused
  const dt = Math.min(elapsed, 100) / 1000;
  const pad = gamepad();
  const presses = [0, 1, 14, 15, 12, 13, 9].map((i) => pressed(pad, i));
  const reading = $('report').open;
  if (reading && (presses[0] || presses[1])) $('report').close();
  const [cross, circle, padLeft, padRight, padUp, padDown, options] = reading ? [] : presses;
  const heard = { walked: 0, moving: false, current: false, burning: false };
  if (mode === 'walk') {
    heard.walked = move(dt, pad);
    guideLeft -= dt;
    const [patient, surgeon] = [near(BEDSIDE), near(CONSOLE)];
    $('prompt').hidden = !patient && !surgeon;
    $('prompt').lastChild.textContent = patient ? ' Work at the table' : ' Use robot';
    $('not-ready').hidden = patient || !surgeon || table.finished;
    if (!$('not-ready').hidden) $('prompt').hidden = true;
    if (guideLeft < 0 || !$('prompt').hidden || !$('not-ready').hidden) $('guide').hidden = true;
    if (cross) use();
    if (circle) leaveRoom();
  } else if (mode === 'table') {
    // On the gamepad, the cross pad walks through the buttons. Cross presses one, or works with the tool once a tool is chosen.
    if (padLeft || padRight) step($('table'), padRight ? 1 : -1);
    if (padUp || padDown) step($('table'), padDown ? 1 : -1, true);
    if (cross) { const on = document.activeElement; if (on?.matches('#table button')) on.click(); else table.press(); }
    if (options) $('ask').click();
    if (table.start && pad && !pad.buttons[0].pressed && !held.has(' ') && !held.has('enter') && padHeld) table.release();
    if (circle) useTable(false);
  } else if (mode === 'robot') {
    const pointing = exposure.pointing;
    if (pad && pad.axes.some((v) => stick(v))) chosen = null; // back to the picture: Cross no longer means the button
    const onButton = cross && chosen && chosen === document.activeElement;
    if (pointing) { if (cross && !onButton) exposure.press(); } else heard.moving = exposure.guard(panel.arm, () => panel.update(dt));
    exposure.update(dt, exposure.pointing ? aim(pad) : [0, 0]);
    dissection.update(dt, panel.arm === cart.arms.PSM1);
    Object.assign(heard, dissection.burning);
    if (padLeft) pickArm('PSM2');
    if (padRight) pickArm('PSM1');
    if (padUp) pickArm('ECM');
    if (padDown) chosen = step($('robot'), 1);
    if (onButton) { chosen.click(); if (exposure.pointing) chosen = null; } // the next Cross answers
    if (options) $($('robot').dataset.phase === '3' ? 'hint-3' : 'hint-2').click();
    if (circle) leaveRobot();
  }
  time(elapsed / 1000, heard.walked > 0);
  if (mode !== 'walk') $('guide').hidden = true;
  binds();
  sound.update(dt, now / 1000, heard);
  ring.update(dt, mode === 'robot' ? field.camera : mode === 'table' ? table.camera : null, canvas);
  padHeld = Boolean(pad?.buttons[0].pressed);
  table.update(dt, mode === 'table' ? aim(pad) : [0, 0]);
  if (dimNow !== dimGoal) {
    dimNow = THREE.MathUtils.clamp(dimNow + Math.sign(dimGoal - dimNow) * dt / 1.3, 0, 1);
    room.setDim(dimNow * dimNow * (3 - 2 * dimNow));
  }
  camera.position.set(me.x, EYE_HEIGHT, me.z);
  camera.rotation.set(me.pitch, me.yaw, 0);

  count += 1;
  if (count % 5 === 0) { // screens refresh a few at a time
    const live = room.screens.filter((s) => LIVE.includes(s.name));
    drawScreen(live[(count / 5) % live.length], now / 1000);
  }
  if (mode === 'robot' || mode === 'table') stale = 60;
  else if (prepared && stale && count % 8 === 0) { stale -= 1; field.renderToScreens(renderer, scene); }
  if (mode === 'robot') {
    field.draw(renderer, scene);
  } else if (mode === 'table') {
    renderer.toneMappingExposure = 0.8; // the lamps are bright this close
    table.render(renderer, scene, innerWidth - 330, innerHeight);
    renderer.toneMappingExposure = 1.3;
  } else if (briefingOpen()) {
    briefing.render((view, eye) => field.paint(renderer, view, eye, 'robot'), now, dt);
  } else {
    field.paint(renderer, scene, camera);
  }

  // shortcut: a slow computer gets its pixels back only at the next visit. Add a full quality setting in step 10.
  if (elapsed && prepared) {
    stats.frames += 1;
    stats.time += elapsed;
    if (pace.frame(elapsed)) {
      if (field.fine !== pace.fine) setFine(pace.fine);
      resize();
    }
  }
  if (stats.time > 1000) Object.assign(stats, { fps: Math.round((1000 * stats.frames) / stats.time), frames: 0, time: 0 });
}

function resize() {
  const side = mode === 'robot' || mode === 'table' ? 330 : 0;
  renderer.setPixelRatio(pace.ratio);
  $('view').style.left = `${side}px`;
  const [width, height] = [Math.max(1, innerWidth - side), innerHeight];
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  field?.resize(width / height);
  table?.resize(width / height);
}

// ---------------------------------------------------------------- start

try {
  let loadedRoom;
  [loadedRoom, parts, anatomy] = await Promise.all([Room.load((share) => { $('progress').value = share * 0.95; }), loadRobot(specs), AnatomyView.load()]);
  room = loadedRoom;
  cart = new PatientCart(specs);
  cart.attachMeshes(parts);
  dockCart(cart);
  for (const name of ['PSM1', 'PSM2']) if (cart.arms[name].has('jaw')) cart.arms[name].set('jaw', 0.5);
} catch (error) {
  $('status').textContent = 'The room could not be loaded. Check your connection and reload the page.';
  throw error;
}
cart.root.traverse((o) => { if (o.isMesh) o.material.envMapIntensity = 0.65; }); // the room's reflections do not know what stands in their way
scene.add(room.root, cart.root);
const cables = dressCart(cart, scene);
moveCables = () => { for (const cable of cables) cable.update(); };
field = new FieldView(cart, room.screens.filter((s) => s.name === 'camera'), anatomy);
field.room = room;
scene.add(field.root);
await room.captureReflections(renderer, scene);
canvas.tabIndex = -1;
table = new TableView({ room, field, docking: new Docking(cart, cables), moveCables, canvas, onLeave: () => useTable(false) });
scene.add(table.root);
exposure = new ExposureView({ field, cart, canvas });
dissection = new DissectionView({ field, cart, canvas, exposure, draw: () => field.draw(renderer, scene) });
cart.root.updateMatrixWorld(true);
moveCables();
room.refreshShadows();
panel = new ArmPanel(Object.fromEntries(['joints', 'hint', 'depth', 'error', 'joint', 'tip'].map((id) => [id, $(id)])), field.camera);
panel.tipMode = true; // the easier way first, as in the lab tasks
pickArm('PSM1');
$('left').onclick = () => pickArm('PSM2');
$('right').onclick = () => pickArm('PSM1');
$('scope').onclick = () => pickArm('ECM');
$('leave').onclick = leaveRobot;
function setFine(fine) {
  stale = 60;
  field.setFine(fine);
  for (const id of ['fine', 'fine-2']) $(id).setAttribute('aria-pressed', fine);
}
$('fine').onclick = $('fine-2').onclick = () => {
  setFine(!field.fine);
  pace.choose(field.fine);
  try { localStorage.setItem('fine-graphics', field.fine); } catch { /* storage is off: the choice lasts until the page is closed */ }
};
setFine(pace.fine);
$('enter').onclick = enterRoom;
briefing.setModel(specs, parts, room.reflections[1]);
room.setDim(dimNow);
addEventListener('resize', resize);
resize();
await field.prepareFirst(renderer, briefing.scene, briefing.camera);
renderer.setAnimationLoop(frame); // the arm shows while the room is made ready
$('view').classList.add('lit');
await field.prepareFirst(renderer, scene, camera);
const drawRoom = () => {
  const start = performance.now();
  field.paint(renderer, scene, camera);
  const gl = renderer.getContext();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); // waits until the graphics chip is done
  return performance.now() - start;
};
drawRoom(); // sends the room to the graphics card now, not at the first step inside. The arm is drawn over it before anyone sees it
if (field.fine && pace.judge(Math.min(drawRoom(), drawRoom(), drawRoom()))) { // too slow for the fine graphics: get the plain ones ready before the door opens
  setFine(pace.fine);
  await field.prepareFirst(renderer, briefing.scene, briefing.camera);
  await field.prepareFirst(renderer, scene, camera);
  drawRoom();
}
$('progress').hidden = true;
$('status').textContent = '';
$('enter').hidden = false;
$('enter').focus({ preventScroll: true });
field.prepare(renderer, scene, camera, [[briefing.scene, briefing.camera]]).finally(() => { prepared = true; });
if (import.meta.env.DEV) window.theatre = { sound, voice, ring, me, table, exposure, dissection, pickArm, panel, stats, renderer, camera, room, cart, field, briefing, setDim: (v) => { dimGoal = v; }, mode: () => mode };
