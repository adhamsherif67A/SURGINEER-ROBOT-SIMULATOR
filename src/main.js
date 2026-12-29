import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { testShape } from './shape.js';
import { Tissue, bedHeight } from './tissue.js';

const $ = (id) => document.getElementById(id);
const STEP = 1 / 60;
const CUT_PIXELS = 14;

// ?gpu=low asks the browser for the integrated graphics chip.
const lowPower = new URLSearchParams(location.search).get('gpu') === 'low';
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: lowPower ? 'low-power' : 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const gl = renderer.getContext();
const gpuInfo = gl.getExtension('WEBGL_debug_renderer_info');
$('gpu').textContent = gl.getParameter(gpuInfo ? gpuInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e9eff1');
const camera = new THREE.PerspectiveCamera(40, 1, 0.005, 2);
camera.position.set(0.03, 0.07, 0.17);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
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
function setTool(name) {
  tool = name;
  for (const id of ['grasp', 'dissect']) $(id).setAttribute('aria-pressed', id === name);
  $('hint').textContent = hints[name];
}
$('grasp').onclick = () => setTool('grasp');
$('dissect').onclick = () => setTool('dissect');
$('release').onclick = () => tissue.release();
$('reset').onclick = reset;
addEventListener('keydown', (e) => {
  if (e.key === '1') setTool('grasp');
  if (e.key === '2') setTool('dissect');
  if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) tissue.release();
});

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const point = new THREE.Vector3();
const low = new THREE.Vector3();
let pressed = false;

function aim(x, y) {
  pointer.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
  ray.setFromCamera(pointer, camera);
}
function hitWall() {
  wall.geometry.computeBoundingSphere(); // the shape moves, so the cached sphere is stale
  return ray.intersectObject(wall)[0];
}
function cutUnderPointer() {
  const hit = hitWall();
  for (let i = 0; i < tissue.linkAlive.length; i++) {
    if (!tissue.linkAlive[i]) continue;
    point.fromArray(tissue.pos, 3 * tissue.linkVertex[i]);
    low.fromArray(tissue.linkAnchor, 3 * i);
    point.lerp(low, 0.5);
    // Strands behind the wall are out of reach, as they would be for a real hook.
    if (hit && point.distanceTo(camera.position) > hit.distance + 0.002) continue;
    point.project(camera);
    const dx = (point.x - pointer.x) * innerWidth / 2;
    const dy = (point.y - pointer.y) * innerHeight / 2;
    if (Math.hypot(dx, dy) < CUT_PIXELS) tissue.cutLink(i);
  }
}

// A fast drag jumps many pixels between events, so cut along the whole path.
const lastCut = new THREE.Vector2();
function cutAlongPath(x, y) {
  const steps = Math.ceil(Math.hypot(x - lastCut.x, y - lastCut.y) / CUT_PIXELS);
  for (let i = 1; i <= steps; i++) {
    aim(lastCut.x + (x - lastCut.x) * i / steps, lastCut.y + (y - lastCut.y) * i / steps);
    cutUnderPointer();
  }
  lastCut.set(x, y);
}

const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  aim(e.clientX, e.clientY);
  if (tool === 'grasp') {
    const hit = hitWall();
    if (!hit || !tissue.grabAt(...hit.point)) return;
    dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), hit.point);
  } else {
    lastCut.set(e.clientX, e.clientY);
    cutUnderPointer();
  }
  pressed = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!pressed) return;
  if (tool === 'dissect') { cutAlongPath(e.clientX, e.clientY); return; }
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
  const elapsed = last === undefined ? 0 : now - last;
  last = now;
  // A slow computer slows the tissue down instead of freezing the page.
  owed = Math.min(owed + elapsed / 1000, 3 * STEP);
  const start = performance.now();
  while (owed >= STEP) { tissue.step(STEP); owed -= STEP; }
  solves.push(performance.now() - start);
  if (elapsed) frames.push(elapsed);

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
