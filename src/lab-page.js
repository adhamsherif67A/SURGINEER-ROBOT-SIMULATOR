// What the pages of the lab tasks share: the robot in its lab, steering by tool or by single joints, the two pictures, and the panel.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { held } from './arm-panel.js';
import './audio-buttons.js';
import { either, gamepad, nameAll, onPress, showBinds, step as stepTo, write as fill } from './device.js';
import { LabIntro } from './lab-intro.js';
import { buildLab, reflectLab } from './lab-scene.js';
import { addGrain } from './load-robot.js';
import { loadShapes } from './load-shapes.js';
import { Pace, watchGraphics } from './pace.js';
import { showAnswer } from './phase-panel.js';
import { LOOKS, Picture } from './picture.js';
import { KEYS, PAD, readSpeeds, slowly, trigger } from './robot-input.js';
import { sound } from './sound.js';
import { fineRelief } from './tissue-look.js';
import { voice } from './voice.js';
import { warm } from './warm.js';

export const $ = (id) => document.getElementById(id);
export const say = (kind, text) => showAnswer($('answer'), { kind, text });
/** A message without a sound or a voice. */
export function write(kind, text) { $('answer').className = `answer ${kind}`; fill($('answer'), text); }
export const seconds = (t) => `${t.toFixed(1)} s`;

const fail = (text) => { $('status').textContent = text; $('progress').hidden = true; };
const EASE = 0.09; // seconds to reach full speed
const GRIP = ['b', 'n']; // closes and opens the gripper of an arm whose 7 joints need all other keys
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Starts a task. What it gives:
 * id: the name for saved results. from: where the briefing sees the robot from.
 * robot: a LabRobot. shapes: its .glb. tool: what is steered, an Object3D on the robot. joints: names of the joints that carry it. rest: the pose a 7-joint arm leans to.
 * arms: instead of tool, joints, rest and start, for a robot with two arms: { left, right }, each with these four. choose(side): the learner takes this one.
 * root: the task's own things. start: { place, turn } of the tool. views: { near, whole }, each camera place and target.
 * speeds: { move, turn, joint, slow } in metres and radians per second, slow as a share, chosen for comfort. slowJaw: the same share for the gripper.
 * steer: labels of the controls when the tool is steered, and only these work. hand: label of the gripper's control, if there is one. how: a text for each way to steer.
 * eye: { camera, wide, aim(place, turn, away), show(on) } the small picture. show is called before and after it is drawn.
 * settle(place, turn): moves place out of things, returns a measurement, or null when the tool cannot be there.
 * grip(speed, dt, place, turn): moves the gripper. locked(): the arm stays still. restart(). tick(dt, { place, turn, m, moving, refused }): one frame, returns what sound.update needs.
 */
export async function startLab(task) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (error) {
    fail('This page needs WebGL, the 3D graphics feature of your browser, and it is not available. Try another browser, or turn on hardware acceleration in the browser settings.');
    throw error;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // drawn once for both pictures
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  $('view').append(renderer.domElement);
  const canvas = renderer.domElement;
  watchGraphics(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0f12');
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 12);
  const orbit = new OrbitControls(camera, canvas);
  Object.assign(orbit, { minDistance: 0.2, maxDistance: 2.4, maxPolarAngle: Math.PI * 0.55, enablePan: false, keys: {} });
  const picture = new Picture();

  const { robot, speeds, eye } = task;
  const arms = task.arms ?? { only: task };
  let [arm] = Object.values(arms); // the one that is steered
  const controls = [...Object.keys(KEYS), 'grip'];
  const speed = Object.fromEntries(controls.map((name) => [name, 0]));
  let single = false;
  let fine = true;
  let wanted = true;
  try { wanted = localStorage.getItem('fine-graphics') !== 'false'; } catch { /* storage is off */ }
  const pace = new Pace(Math.min(devicePixelRatio, 2), wanted);
  let last = 0;
  let refused = 0;
  let intro;
  let ready = false; // every shader is built. Before that, a slow frame says nothing about the computer

  // -------------------------------------------------------------- steering

  const [place, turn, step, spin] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Quaternion()];
  const [right, near] = [new THREE.Vector3(), new THREE.Vector3()];
  const hand = () => task.hand && (single && arm.joints.length > 6 ? 'grip' : 'jaw'); // the control of the gripper
  const uses = (name) => name === hand() || (single ? controls.indexOf(name) < arm.joints.length : name in task.steer);

  function readTool() {
    arm.tool.updateWorldMatrix(true, false);
    place.setFromMatrixPosition(arm.tool.matrixWorld);
    arm.tool.getWorldQuaternion(turn);
  }

  /** Moves the arm by one small step. What stands in the way holds the tool back, and the arm gives way. Returns the measurement, or null when the arm stays where it was. */
  function moveArm(dt) {
    const { tool, joints, rest = null } = arm;
    const before = joints.map((name) => robot.get(name));
    readTool();
    if (task.hand) task.grip(speed[hand()], dt, place, turn);
    if (single) {
      joints.forEach((name, i) => robot.set(name, before[i] + speed[controls[i]] * speeds.joint * dt));
      readTool();
    } else {
      const v = (name) => (uses(name) ? speed[name] : 0);
      place.addScaledVector(step.set(0, 0, 0).addScaledVector(right, v('yaw')).addScaledVector(UP, v('pitch')).addScaledVector(near, -v('insertion')).clampLength(0, 1), speeds.move * dt);
      for (const [axis, value] of [[UP, -v('wrist_yaw')], [near, v('wrist_pitch')], [right, v('roll')]]) if (value) turn.premultiply(spin.setFromAxisAngle(axis, value * speeds.turn * dt));
    }
    const wished = step.copy(place);
    const m = task.settle(place, turn);
    const free = single && place.distanceToSquared(wished) < 1e-14;
    const there = m !== null && (free || robot.reach(tool, place, turn, joints, single ? null : rest));
    const inTime = there && joints.every((name, i) => Math.abs(robot.get(name) - before[i]) <= robot.joints[name].velocity * Math.max(dt, 1 / 60));
    if (inTime) return m;
    joints.forEach((name, i) => robot.set(name, before[i]));
    return null;
  }

  function steer(dt) {
    const pad = gamepad();
    const wish = readSpeeds(held, pad);
    const [limit, squeeze] = [(v) => Math.max(-1, Math.min(1, v)), pad ? trigger(pad, 6) - trigger(pad, 7) : 0];
    wish.grip = limit(held.has(GRIP[1]) - held.has(GRIP[0]) + squeeze);
    if (pad && hand() === 'grip') wish.jaw = limit(wish.jaw - squeeze + pad.buttons[15].value - pad.buttons[14].value); // R2 and L2 stay with the gripper
    camera.getWorldDirection(near).negate().setY(0).normalize();
    right.crossVectors(UP, near);
    let fastest = 0;
    for (const name of controls) {
      const slow = !slowly(held, pad) ? 1 : name === hand() ? task.slowJaw : speeds.slow;
      speed[name] += (wish[name] * slow - speed[name]) * Math.min(1, dt / EASE);
      if (Math.abs(speed[name]) < 0.0005) speed[name] = 0;
      if (uses(name)) fastest = Math.max(fastest, Math.abs(speed[name]));
    }
    let m = null;
    const moving = fastest > 0 && !task.locked();
    if (moving) {
      const parts = Math.max(1, Math.ceil(dt * fastest * speeds.move / 0.0005)); // half a millimetre at most, so the tool cannot jump over something thin
      for (let i = 0; i < parts; i++) {
        const now = moveArm(dt / parts);
        if (now === null) { refused += dt / parts; break; }
        refused = 0;
        m = now;
      }
    } else refused = 0;
    readTool();
    const heard = task.tick(dt, { place, turn, m, moving, refused: moving && refused > 0.25 });
    $('stuck').hidden = !(moving && refused > 0.25);
    return { moving, ...heard };
  }

  function restart() {
    for (const { joints, first } of Object.values(arms)) joints.forEach((name, i) => robot.set(name, first[i]));
    task.restart();
    choose(Object.keys(arms)[0]);
  }

  // -------------------------------------------------------------- the panel

  const rows = {};
  /** Steers this arm from now on. The other one stays where it is. */
  function choose(side) {
    arm = arms[side];
    for (const name of controls) speed[name] = 0;
    if (!task.arms) return;
    for (const name of Object.keys(arms)) $(name).setAttribute('aria-pressed', name === side);
    task.choose(side);
    setSingle(single);
  }
  const keysOf = (name) => (KEYS[name] ?? GRIP).map((key) => key.toUpperCase());
  const padOf = (name) => (name === 'jaw' && hand() === 'grip' ? ['D-pad ←', '→'] : PAD[name] ?? PAD.jaw);
  function setSingle(on) {
    single = on;
    $('joint').setAttribute('aria-pressed', on);
    $('tip').setAttribute('aria-pressed', !on);
    $('how').textContent = on ? task.how.single : task.how.tool;
    const row = (label, name) => {
      const tr = document.createElement('tr');
      const keys = document.createElement('td');
      if (name) keysOf(name).forEach((key, i) => keys.append(either('kbd', key, padOf(name)[i]), ' '));
      const value = document.createElement('td');
      tr.append(Object.assign(document.createElement('th'), { scope: 'row', textContent: label }), keys, value);
      return { tr, value };
    };
    $('steer').replaceChildren(...[...(on ? [] : Object.entries(task.steer)), ...(task.hand ? [[hand(), task.hand]] : [])].map(([name, label]) => row(label, name).tr));
    $('joints').replaceChildren(...arm.joints.map((name, i) => (rows[name] = row(`Joint ${i + 1}`, on && controls[i])).tr));
    $('angles').open = on;
    const bind = (name, label) => [keysOf(name), padOf(name).filter(Boolean).join(' '), label];
    showBinds([
      ...(on ? arm.joints.map((_, i) => bind(controls[i], `Joint ${i + 1}`)) : Object.entries(task.steer).map(([name, label]) => bind(name, label))),
      ...(task.hand ? [bind(hand(), task.hand)] : []),
      [['Shift'], 'L1', 'Slowly'],
      ...(task.arms ? [[['H'], '○', 'Other hand']] : []),
      [['T'], '△', on ? 'Steer the tool' : 'Single joints'],
      [[], 'D-pad ↕, ✕', 'Panel buttons and Back'],
    ], on && 'Single joints');
  }

  function showAngles() {
    if ($('angles').open) arm.joints.forEach((name, i) => {
      const { value, lower, upper } = robot.joints[name];
      const atLimit = Math.min(value - (lower ?? -Infinity), (upper ?? Infinity) - value) < 1e-4;
      rows[name].value.textContent = `${THREE.MathUtils.radToDeg(value).toFixed(1)}°${atLimit ? ', limit' : ''}`;
      rows[name].tr.className = `${single && speed[controls[i]] ? 'active' : ''} ${atLimit ? 'limit' : ''}`;
    });
  }

  function look(name) {
    camera.position.set(...task.views[name][0]);
    orbit.target.set(...task.views[name][1]);
    for (const id of Object.keys(task.views)) $(id).setAttribute('aria-pressed', id === name);
  }
  orbit.addEventListener('start', () => { for (const id of Object.keys(task.views)) $(id).setAttribute('aria-pressed', false); });

  function setFine(on) {
    fine = fineRelief.value = on;
    $('fine').setAttribute('aria-pressed', on);
  }

  // -------------------------------------------------------------- every frame

  const box = { w: 0, h: 0 };
  function draw() {
    renderer.shadowMap.needsUpdate = true;
    LOOKS.bench.focus = camera.position.distanceTo(orbit.target);
    const render = () => renderer.render(scene, camera);
    if (fine) picture.draw(renderer, camera, render, 'bench'); else render();
    readTool();
    eye.aim(place, turn, near.clone().negate());
    const [x, y] = [canvas.clientWidth - box.w - 18, canvas.clientHeight - box.h - 18];
    renderer.setScissorTest(true);
    renderer.setScissor(x, y, box.w, box.h);
    renderer.setViewport(x, y, box.w, box.h);
    eye.show?.(true);
    renderer.render(scene, eye.camera);
    eye.show?.(false);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
  }

  let [toggled, swapped] = [false, false];
  function frame(now) {
    const elapsed = last ? now - last : 0;
    last = now;
    const dt = Math.min(elapsed, 100) / 1000;
    if (intro.open) {
      renderer.shadowMap.needsUpdate = true;
      intro.render((view, eye) => { const render = () => renderer.render(view, eye); if (fine) picture.draw(renderer, eye, render, 'robot'); else render(); }, now, dt);
    } else work(now, dt);
    // shortcut: a slow computer gets its pixels back only at the next visit. Add a full quality setting in step 10.
    if (!elapsed || !ready) return;
    if (pace.frame(elapsed)) {
      if (fine !== pace.fine) setFine(pace.fine);
      resize();
    }
  }

  /** One frame of the task itself. */
  function work(now, dt) {
    const toggle = held.has('t') || Boolean(gamepad()?.buttons[3].pressed);
    if (toggle && !toggled) setSingle(!single);
    toggled = toggle;
    const swap = task.arms && (held.has('h') || Boolean(gamepad()?.buttons[1].pressed));
    if (swap && !swapped) choose(arm === arms.left ? 'right' : 'left');
    swapped = swap;
    $('pad').textContent = gamepad() ? 'connected' : 'not connected';
    sound.update(dt, now / 1000, { patient: false, ...steer(dt) });
    showAngles();
    orbit.update();
    draw();
  }

  function resize() {
    const { clientWidth, clientHeight } = $('view');
    renderer.setPixelRatio(pace.ratio);
    renderer.setSize(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    box.w = Math.round(Math.min(eye.wide, clientWidth * 0.36));
    box.h = Math.round(box.w / 1.25);
    Object.assign($('eye').style, { width: `${box.w + 4}px`, height: `${box.h + 4}px` });
  }

  // -------------------------------------------------------------- start

  scene.add(buildLab());
  reflectLab(renderer, scene);
  try {
    const { scene: shapes } = await loadShapes(task.shapes, (share) => { $('progress').value = share; });
    const seen = new Set();
    shapes.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; seen.add(o.material); } });
    seen.forEach(addGrain);
    robot.attach(shapes);
  } catch (error) {
    fail('The robot could not be loaded. Check your connection and reload the page.');
    throw error;
  }
  scene.add(robot.root, task.root);
  for (const a of Object.values(arms)) {
    let there = robot.travel(a.tool, a.start.place, a.start.turn, a.joints, a.rest);
    for (let i = 0; a.rest && i < 80; i++) there &&= robot.reach(a.tool, a.start.place, a.start.turn, a.joints, a.rest); // again and again, until a 7-joint arm leans to its rest pose as far as it can
    if (!there) throw new Error('The start is out of reach');
    a.first = a.joints.map((name) => robot.get(name));
    if (task.arms) $(Object.keys(arms).find((side) => arms[side] === a)).onclick = (e) => choose(e.currentTarget.id);
  }

  let chosen = null; // the button of the panel that the controller is on
  onPress((i) => {
    if (intro.open) return;
    if (i === 12 || i === 13) chosen = stepTo(document.querySelector('.side'), i === 13 ? 1 : -1);
    if (i === 0 && chosen && chosen === document.activeElement) chosen.click();
  });
  $('joint').onclick = () => setSingle(true);
  $('tip').onclick = () => setSingle(false);
  $('near').onclick = () => look('near');
  $('whole').onclick = () => look('whole');
  $('again').onclick = restart;
  $('fine').onclick = () => {
    setFine(!fine);
    pace.choose(fine);
    try { localStorage.setItem('fine-graphics', fine); } catch { /* storage is off: the choice lasts until the page is closed */ }
  };
  setFine(pace.fine);
  addEventListener('resize', resize);
  setSingle(false);
  $('first-keys').replaceChildren(...[...$('steer').children].map((row) => row.cloneNode(true)));
  nameAll();
  look('near');
  intro = new LabIntro({ task: task.id, robot, from: new THREE.Vector3(...task.from), environment: scene.environment });
  const { studio } = intro;
  resize();
  await warm(renderer, studio.scene, studio.camera, fine ? picture.whole : null);
  renderer.setAnimationLoop(frame); // the robot shows while the lab is made ready
  $('view').classList.add('lit');
  scene.add(robot.root); // in the lab for a moment: a shader depends on the lamps around it
  const shaders = [warm(renderer, scene, camera, picture.whole), warm(renderer, scene, camera)];
  studio.scene.add(robot.root);
  await Promise.all([...shaders, warm(renderer, studio.scene, studio.camera, fine ? null : picture.whole)]);
  ready = true;
  $('progress').hidden = true;
  $('status').textContent = '';
  $('enter').hidden = false;
  $('enter').focus({ preventScroll: true });
  $('enter').onclick = async () => {
    $('enter').disabled = true;
    sound.start(); // browsers want a click first
    voice.ready = true;
    $('fade').style.opacity = 1;
    await new Promise((done) => { setTimeout(done, 380); });
    intro.close();
    scene.add(robot.root);
    resize();
    restart();
    $('fade').style.opacity = 0;
  };
  if (import.meta.env.DEV) window.lab = { ...task, intro, choose, camera, orbit, scene, renderer, held, speed, frame, steer, draw };
}
