import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cutAlongPath } from './cut.js';
import { testShape } from './shape.js';
import { Tissue, bedHeight } from './tissue.js';
import { keyOf } from './robot-input.js';

const $ = (id) => document.getElementById(id);
const STEP = 1 / 60;

// ?gpu=low asks the browser for the integrated graphics chip.
const lowPower = new URLSearchParams(location.search).get('gpu') === 'low';
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: lowPower ? 'low-power' : 'high-performance' });
} catch (error) {
  $('hint').textContent = 'This page needs WebGL, the 3D graphics feature of your browser, and it is not available. Try another browser, or turn on hardware acceleration in the browser settings.';
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const gl = renderer.getContext();
const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
$('gpu').textContent = gl.getParameter(gpuInfo ? gpuInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1b2033');
const camera = new THREE.PerspectiveCamera(40, 1, 0.005, 2);
camera.position.set(0.03, 0.07, 0.17);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
orbit.touches.ONE = null; // one finger pulls or cuts
orbit.maxPolarAngle = Math.PI * 0.4; // never look up through the liver
orbit.minDistance = 0.06;
orbit.maxDistance = 0.4;

scene.add(new THREE.HemisphereLight('#ffffff', '#b98f86', 1.6));
const lamp = new THREE.DirectionalLight('#ffffff', 2.4);
lamp.position.set(0.08, 0.2, 0.1);
lamp.castShadow = true;
lamp.shadow.mapSize.set(1024, 1024);
Object.assign(lamp.shadow.camera, { left: -0.1, right: 0.1, top: 0.1, bottom: -0.1, near: 0.05, far: 0.5 });
lamp.shadow.bias = -0.0005;
lamp.shadow.normalBias = 0.0005;
scene.add(lamp);

const bedGeometry = new THREE.PlaneGeometry(0.18, 0.13, 90, 64).rotateX(-Math.PI / 2);
const bedPos = bedGeometry.attributes.position;
for (let i = 0; i < bedPos.count; i++) bedPos.setY(i, bedHeight(bedPos.getX(i), bedPos.getZ(i)) - 0.0006);
bedGeometry.computeVertexNormals();
const bed = new THREE.Mesh(bedGeometry, new THREE.MeshPhysicalMaterial({ color: '#7d2f28', roughness: 0.45, clearcoat: 0.4, side: THREE.DoubleSide }));
bed.receiveShadow = true;
scene.add(bed);

const wall = new THREE.Mesh(undefined, new THREE.MeshPhysicalMaterial({ color: '#7f9a6b', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
wall.castShadow = true;
wall.receiveShadow = true;
wall.frustumCulled = false;
scene.add(wall);

const strandShape = new THREE.CylinderGeometry(0.00028, 0.00045, 1, 5).translate(0, 0.5, 0);
const strandMaterial = new THREE.MeshStandardMaterial({ color: '#ecd9a8', roughness: 0.6 });
const cursor = new THREE.Mesh(new THREE.SphereGeometry(0.0018, 16, 12), new THREE.MeshBasicMaterial({ color: '#0b6e8a' }));
cursor.visible = false;
scene.add(cursor);

let tissue;
let strands;
function reset() {
  wall.geometry.dispose();
  wall.geometry = testShape();
  wall.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
  tissue = new Tissue(wall.geometry.attributes.position.array, Uint32Array.from(wall.geometry.index.array));
  if (strands) { scene.remove(strands); strands.dispose(); }
  strands = new THREE.InstancedMesh(strandShape, strandMaterial, tissue.linkAlive.length);
  strands.frustumCulled = false;
  scene.add(strands);
}

const hints = {
  grasp: 'Drag the green tissue to pull it. It stays held until you release it.',
  dissect: 'Lift the tissue first, then drag across the pale strands to cut them.',
};
let tool;
let pressed = false;
function setTool(name) {
  tool = name;
  pressed = false; // a drag never carries over to another tool
  for (const id of ['grasp', 'dissect']) $(id).setAttribute('aria-pressed', id === name);
  $('hint').textContent = hints[name];
}
$('grasp').onclick = () => setTool('grasp');
$('dissect').onclick = () => setTool('dissect');
$('release').onclick = () => tissue.release();
$('reset').onclick = reset;
addEventListener('keydown', (e) => {
  const key = keyOf(e);
  if (key === '1') setTool('grasp');
  if (key === '2') setTool('dissect');
  if (key === 'r' && !e.ctrlKey && !e.metaKey) tissue.release();
});

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const point = new THREE.Vector3();
const low = new THREE.Vector3();

function aim(x, y) {
  pointer.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
  ray.setFromCamera(pointer, camera);
}
function hitWall() {
  wall.geometry.computeBoundingSphere(); // the shape moves, so the cached sphere is stale
  return ray.intersectObject(wall)[0];
}

const lastCut = new THREE.Vector2();
const nextCut = new THREE.Vector2();
function cutTo(x, y) {
  nextCut.set(x, y);
  cutAlongPath(tissue, wall, camera, lastCut, nextCut, innerWidth, innerHeight);
  lastCut.copy(nextCut);
}

const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (tool === 'grasp') {
    aim(e.clientX, e.clientY);
    const hit = hitWall();
    if (!hit || !tissue.grabAt(...hit.point)) return;
    dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), hit.point);
  } else {
    lastCut.set(e.clientX, e.clientY);
    cutTo(e.clientX, e.clientY);
  }
  pressed = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!pressed) return;
  if (tool === 'dissect') { cutTo(e.clientX, e.clientY); return; }
  aim(e.clientX, e.clientY);
  if (ray.ray.intersectPlane(dragPlane, point)) tissue.moveGrab(...point);
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { pressed = false; });

const up = new THREE.Vector3(0, 1, 0);
const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
function drawStrands() {
  for (let i = 0; i < tissue.linkAlive.length; i++) {
    if (tissue.linkAlive[i]) {
      low.fromArray(tissue.linkAnchor, 3 * i);
      point.fromArray(tissue.pos, 3 * tissue.linkVertex[i]).sub(low);
      const length = point.length();
      turn.setFromUnitVectors(up, point.divideScalar(length || 1));
      matrix.compose(low, turn, size.set(1, length, 1));
    } else {
      matrix.makeScale(0, 0, 0);
    }
    strands.setMatrixAt(i, matrix);
  }
  strands.instanceMatrix.needsUpdate = true;
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

let last;
let owed = 0;
let frames = [];
let solves = [];
function frame(now) {
  let elapsed = last === undefined ? 0 : now - last;
  if (elapsed > 500) elapsed = 0; // the page was hidden or paused, so this is not a slow frame
  last = now;
  // A slow computer slows the tissue down instead of freezing the page.
  owed = Math.min(owed + elapsed / 1000, 3 * STEP);
  const start = performance.now();
  while (owed >= STEP) { tissue.step(STEP); owed -= STEP; }
  if (elapsed) {
    solves.push(performance.now() - start);
    frames.push(elapsed);
  }

  wall.geometry.attributes.position.needsUpdate = true;
  wall.geometry.computeVertexNormals();
  drawStrands();
  cursor.visible = Boolean(tissue.grab);
  if (tissue.grab) cursor.position.fromArray(tissue.grab.at);
  orbit.update();
  renderer.render(scene, camera);

  if (frames.reduce((a, b) => a + b, 0) > 1000) {
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    const worst = [...frames].sort((a, b) => b - a)[Math.floor(frames.length * 0.05)];
    $('fps').textContent = (1000 / mean(frames)).toFixed(0);
    $('slow').textContent = `${worst.toFixed(1)} ms`;
    $('solve').textContent = `${mean(solves).toFixed(1)} ms`;
    frames = [];
    solves = [];
  }
  $('left').textContent = tissue.linksLeft;
  $('cut').textContent = tissue.cut;
  $('torn').textContent = tissue.torn;
}

resize();
reset();
setTool('grasp');
renderer.setAnimationLoop(frame);
