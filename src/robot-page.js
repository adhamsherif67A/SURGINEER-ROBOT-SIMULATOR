import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DRIVEN, RobotArm } from './robot-arm.js';
import { ArmPanel } from './arm-panel.js';
import { gamepad } from './device.js';
import { loadRobot } from './load-robot.js';
import specs from './robot-joints.json';

const $ = (id) => document.getElementById(id);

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
scene.background = new THREE.Color('#1b2033');
const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 20);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.maxPolarAngle = Math.PI * 0.52;
orbit.minDistance = 0.08;
orbit.maxDistance = 6;

scene.add(new THREE.HemisphereLight('#ffffff', '#9fb0b6', 2.8));
const lamp = new THREE.DirectionalLight('#ffffff', 2.2);
lamp.position.set(1.5, 4, 2);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
Object.assign(lamp.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 8 });
lamp.shadow.normalBias = 0.01;
scene.add(lamp);
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2c3350', roughness: 0.8 }));
floor.receiveShadow = true;
scene.add(floor);

const setup = new RobotArm(specs.setup.filter((j) => j.child === 'SUJ_cart' || j.child.includes('PSM1')));
setup.root.rotation.x = -Math.PI / 2; // the source uses Z as up, three.js uses Y
for (const [name, value] of Object.entries(SETUP)) setup.set(name, value);
scene.add(setup.root);
const mount = setup.links.SUJ_PSM1_RCM;
const centre = new THREE.Mesh(new THREE.SphereGeometry(0.006, 20, 14), new THREE.MeshBasicMaterial({ color: '#0b6e8a' }));
mount.add(centre);

let arms;
let arm;
let closeUp = false;
const tip = new THREE.Vector3();
const lookedAt = new THREE.Vector3();

function setInstrument(name) {
  const old = arm;
  if (old) mount.remove(old.root);
  arm = arms[name];
  for (const joint of DRIVEN) if (old?.has(joint) && arm.has(joint)) arm.set(joint, old.get(joint));
  mount.add(arm.root);
  for (const id of ['hook', 'maryland']) $(id).setAttribute('aria-pressed', id === name);
  panel.setArm(arm);
}

function setView(close) {
  closeUp = close;
  $('whole').setAttribute('aria-pressed', !close);
  $('close').setAttribute('aria-pressed', close);
  arm.worldPosition(arm.tipLink, tip);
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

function resetPose() {
  for (const name of DRIVEN) if (arm.has(name)) arm.set(name, START[name] ?? 0);
}

const panel = new ArmPanel(Object.fromEntries(['joints', 'hint', 'depth', 'error', 'joint', 'tip'].map((id) => [id, $(id)])), camera);

let last;
let frames = [];
function frame(now) {
  let elapsed = last === undefined ? 0 : now - last;
  last = now;
  if (elapsed > 500) elapsed = 0; // the page was hidden or paused
  $('pad').textContent = gamepad() ? 'connected' : 'not connected';
  panel.update(Math.min(elapsed, 100) / 1000);
  arm.worldPosition(arm.tipLink, tip);
  if (closeUp) {
    camera.position.add(tip).sub(lookedAt);
    orbit.target.copy(tip);
    lookedAt.copy(tip);
  }
  orbit.update();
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
  const parts = await loadRobot(specs);
  setup.attachMeshes(parts);
  arms = { hook: new RobotArm(specs.hook), maryland: new RobotArm(specs.maryland) };
  for (const one of Object.values(arms)) one.attachMeshes(parts);
} catch (error) {
  $('hint').textContent = 'The robot model could not be loaded. Check your connection and reload the page.';
  throw error;
}

setInstrument('hook');
resetPose();
setView(false);
$('hook').onclick = () => setInstrument('hook');
$('maryland').onclick = () => setInstrument('maryland');
$('whole').onclick = () => setView(false);
$('close').onclick = () => setView(true);
$('reset').onclick = resetPose;
renderer.setAnimationLoop(frame);
