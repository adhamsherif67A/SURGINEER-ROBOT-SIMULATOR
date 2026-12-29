import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRIVEN, RobotArm } from './robot-arm.js';
import { KEYS, readSpeeds } from './robot-input.js';
import specs from './robot-joints.json';

const $ = (id) => document.getElementById(id);

// Full speed of each control: radians or metres per second. Chosen for comfort, not taken from the real machine.
const SPEED = { yaw: 0.35, pitch: 0.35, insertion: 0.06, roll: 1.2, wrist_pitch: 1, wrist_yaw: 1, jaw: 1.2 };
const TIP_SPEED = 0.04;
const SLOW = 0.25;
const NAMES = { yaw: 'Yaw', pitch: 'Pitch', insertion: 'Insertion', roll: 'Roll', wrist_pitch: 'Wrist pitch', wrist_yaw: 'Wrist yaw', jaw: 'Jaws' };
const TIP_NAMES = { yaw: 'Tip left, right', pitch: 'Tip down, up', insertion: 'Tip nearer, deeper' };
// Setup arm pose. It is set once and never driven.
const SETUP = { SUJ_PSM1_J0: 0.4, SUJ_PSM1_J1: -0.9, SUJ_PSM1_J2: 1.1, SUJ_PSM1_J3: -0.4 };
const START = { insertion: 0.12, jaw: 0.5 };

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (error) {
  $('hint').textContent = 'This page needs WebGL, the 3D graphics feature of your browser, and it is not available. Try another browser, or turn on hardware acceleration in the browser settings.';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
$('view').append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9eff1');
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 20);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.maxPolarAngle = Math.PI * 0.52;
orbit.minDistance = 0.08;
orbit.maxDistance = 6;

scene.add(new THREE.HemisphereLight('#ffffff', '#9fb0b6', 1.8));
const lamp = new THREE.DirectionalLight('#ffffff', 2.2);
lamp.position.set(1.5, 4, 2);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
Object.assign(lamp.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 8 });
lamp.shadow.normalBias = 0.01;
scene.add(lamp);
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#c7d3d7', roughness: 0.8 }));
floor.receiveShadow = true;
scene.add(floor);

const setup = new RobotArm(specs.setup);
setup.root.rotation.x = -Math.PI / 2; // the source uses Z as up, three.js uses Y
for (const [name, value] of Object.entries(SETUP)) setup.set(name, value);
scene.add(setup.root);
const mount = setup.links.SUJ_PSM1_RCM;
const centre = new THREE.Mesh(new THREE.SphereGeometry(0.006, 20, 14), new THREE.MeshBasicMaterial({ color: '#0b6e8a' }));
mount.add(centre);

let arms;
let arm;
let instrument;
let tipMode = false;
let closeUp = false;
const tip = new THREE.Vector3();
const lookedAt = new THREE.Vector3();

function setInstrument(name) {
  const old = arm;
  if (old) mount.remove(old.root);
  instrument = name;
  arm = arms[name];
  for (const joint of DRIVEN) if (old?.has(joint) && arm.has(joint)) arm.set(joint, old.get(joint));
  mount.add(arm.root);
  for (const id of ['hook', 'maryland']) $(id).setAttribute('aria-pressed', id === name);
  drawRows();
}

function setTipMode(on) {
  tipMode = on;
  $('joint').setAttribute('aria-pressed', !on);
  $('tip').setAttribute('aria-pressed', on);
  $('hint').textContent = on
    ? 'You steer the tip as you see it on screen. The computer works out yaw, pitch and insertion.'
    : 'Each pair of keys moves one joint of the arm.';
  drawRows();
}

function setView(close) {
  closeUp = close;
  $('whole').setAttribute('aria-pressed', !close);
  $('close').setAttribute('aria-pressed', close);
  arm.worldPosition('PSM1_tool_tip_link', tip);
  if (close) {
    orbit.target.copy(tip);
    camera.position.copy(tip).add(new THREE.Vector3(0.14, 0.09, 0.22));
  } else {
    // Look at the arm from its side, halfway between its base and the entry point.
    const entry = arm.worldPosition('PSM1_RCM_link');
    const base = arm.worldPosition('PSM1_base_link');
    const side = new THREE.Vector3().subVectors(entry, base).setY(0).normalize().cross(THREE.Object3D.DEFAULT_UP);
    orbit.target.lerpVectors(entry, base, 0.5);
    camera.position.copy(orbit.target).addScaledVector(side, 1.7 / Math.min(1, camera.aspect)).add(new THREE.Vector3(0, 0.35, 0));
  }
  lookedAt.copy(orbit.target);
}

const rows = {};
function drawRows() {
  $('joints').replaceChildren(...DRIVEN.filter((name) => arm.has(name)).map((name) => {
    const row = document.createElement('tr');
    const label = document.createElement('th');
    label.scope = 'row';
    label.textContent = (tipMode && TIP_NAMES[name]) || NAMES[name];
    const keys = document.createElement('td');
    for (const key of KEYS[name]) {
      const cap = document.createElement('kbd');
      cap.textContent = key.toUpperCase();
      keys.append(cap, ' ');
    }
    const value = document.createElement('td');
    row.append(label, keys, value);
    rows[name] = { row, value };
    return row;
  }));
}

function resetPose() {
  for (const name of DRIVEN) if (arm.has(name)) arm.set(name, START[name] ?? 0);
}

const held = new Set();
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !arm) return;
  if (e.key.toLowerCase() === 't' && !e.repeat) setTipMode(!tipMode);
  held.add(e.key.toLowerCase());
});
addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => held.clear()); // otherwise a key released outside the page keeps moving the arm

let trianglePressed = false;
function readPad() {
  const pad = navigator.getGamepads().find((p) => p?.mapping === 'standard') ?? null;
  $('pad').textContent = pad ? 'connected' : 'not connected';
  const triangle = Boolean(pad?.buttons[3].pressed);
  if (triangle && !trianglePressed) setTipMode(!tipMode);
  trianglePressed = triangle;
  return pad;
}

const step = new THREE.Vector3();
function drive(speeds, dt) {
  const amount = dt * (held.has('shift') ? SLOW : 1);
  for (const name of DRIVEN) {
    if (!arm.has(name) || !speeds[name] || (tipMode && name in TIP_NAMES)) continue;
    arm.set(name, arm.get(name) + speeds[name] * SPEED[name] * amount);
  }
  if (!tipMode) return;
  step.set(speeds.yaw, speeds.pitch, -speeds.insertion);
  if (step.lengthSq() === 0) return;
  arm.moveTip(step.clampLength(0, 1).applyQuaternion(camera.quaternion).multiplyScalar(TIP_SPEED * amount));
}

function showValues(speeds) {
  for (const name of DRIVEN) {
    if (!arm.has(name)) continue;
    const value = arm.get(name);
    const atLimit = arm.joints[name].limit.some((limit) => Math.abs(limit - value) < 1e-6);
    const amount = name === 'insertion' ? `${(value * 1000).toFixed(0)} mm` : `${THREE.MathUtils.radToDeg(value).toFixed(0)}°`;
    // In tip control the row names a tip direction, so say which joint the number belongs to.
    const text = tipMode && name in TIP_NAMES ? `${NAMES[name].toLowerCase()} ${amount}` : amount;
    rows[name].value.textContent = atLimit ? `${text}, limit` : text;
    rows[name].row.className = `${speeds[name] ? 'active' : ''} ${atLimit ? 'limit' : ''}`;
  }
  const entry = arm.worldPosition('PSM1_RCM_link');
  const along = new THREE.Vector3().setFromMatrixColumn(arm.links.PSM1_adaptor_link.matrixWorld, 2);
  $('depth').textContent = `${(tip.clone().sub(entry).dot(along) * 1000).toFixed(0)} mm`;
  $('error').textContent = `${(arm.remoteCentreError() * 1000).toFixed(2)} mm`;
}

let last;
let frames = [];
function frame(now) {
  let elapsed = last === undefined ? 0 : now - last;
  last = now;
  if (elapsed > 500) elapsed = 0; // the page was hidden or paused
  const speeds = readSpeeds(held, readPad());
  drive(speeds, Math.min(elapsed, 100) / 1000);
  arm.worldPosition('PSM1_tool_tip_link', tip);
  if (closeUp) {
    camera.position.add(tip).sub(lookedAt);
    orbit.target.copy(tip);
    lookedAt.copy(tip);
  }
  orbit.update();
  showValues(speeds);
  renderer.render(scene, camera);
  if (elapsed) frames.push(elapsed);
  const total = frames.reduce((a, b) => a + b, 0);
  if (total > 1000) {
    $('fps').textContent = (1000 * frames.length / total).toFixed(0);
    frames = [];
  }
}

function resize() {
  const { clientWidth, clientHeight } = $('view');
  renderer.setSize(clientWidth, clientHeight);
  camera.aspect = clientWidth / clientHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

try {
  const { scene: library } = await new GLTFLoader().loadAsync('./robot.glb');
  library.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  // The loader removes slashes and dots from names, so look each part up the same way.
  const names = [...new Set(Object.values(specs).flat().flatMap((j) => j.visuals).map((v) => v.mesh).filter(Boolean))];
  const parts = new Map(names.map((name) => [name, library.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name))]));
  setup.attachMeshes(parts);
  arms = { hook: new RobotArm(specs.hook), maryland: new RobotArm(specs.maryland) };
  for (const one of Object.values(arms)) one.attachMeshes(parts);
} catch (error) {
  $('hint').textContent = 'The robot model could not be loaded. Check your connection and reload the page.';
  throw error;
}

setInstrument('hook');
resetPose();
setTipMode(false);
setView(false);
$('joint').onclick = () => setTipMode(false);
$('tip').onclick = () => setTipMode(true);
$('hook').onclick = () => setInstrument('hook');
$('maryland').onclick = () => setInstrument('maryland');
$('whole').onclick = () => setView(false);
$('close').onclick = () => setView(true);
$('reset').onclick = resetPose;
renderer.setAnimationLoop(frame);
