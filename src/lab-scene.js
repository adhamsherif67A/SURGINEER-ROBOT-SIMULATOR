// The robot lab: a bench with threaded holes in a dim room. Our own design, with no real lab as a model. Metres, y up, the robot stands at 0, 0, 0 and looks along x.
import {
  BoxGeometry, CircleGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, SpotLight, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { addGrain } from './load-robot.js';

const FLOOR = -0.76;
const GRID = 0.025; // holes of a common optical breadboard
const BENCH = { x: 0.28, wide: 0.95, long: 1.6, thick: 0.05 };

/** name: gives the material its fine detail, see surface-look.js. */
export function material(name, color, roughness, metalness = 0, more = {}) {
  const made = new MeshStandardMaterial({ name, color, roughness, metalness, ...more });
  addGrain(made);
  return made;
}

/** A mesh that throws and catches shadows. */
export function solid(geometry, look, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, look);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
export const block = (w, h, d, round = 0.003) => new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.1, h / 2.1, d / 2.1));

export function buildLab() {
  const root = new Group();
  const looks = {
    floor: material('floor', '#3d464d', 0.55),
    wall: material('wall', '#55626c', 0.9),
    top: material('steel', '#7d868c', 0.5, 0.75),
    frame: material('steel', '#aab1b5', 0.42, 0.9),
    dark: material('darkPlastic', '#1b2024', 0.55),
    white: material('white', '#cfd4d6', 0.5),
    blue: material('greyPlastic', '#2f5f78', 0.55),
  };
  const put = (...args) => { const m = solid(...args); root.add(m); return m; };

  const floor = put(new PlaneGeometry(9, 9).rotateX(-Math.PI / 2), looks.floor, 0, FLOOR, 0);
  floor.castShadow = false;
  for (const [x, z, turn] of [[-1.9, 0, Math.PI / 2], [0, -2.6, 0], [0, 2.6, Math.PI]]) {
    const wall = put(new PlaneGeometry(9, 3.4).rotateY(turn), looks.wall, x, FLOOR + 1.7, z);
    wall.castShadow = false;
  }
  const strip = new Mesh(new BoxGeometry(0.012, 0.022, 5.2), new MeshBasicMaterial({ color: new Color('#5fd6e0').multiplyScalar(1.5) }));
  strip.position.set(-1.88, 0.52, 0);
  root.add(strip);

  // The bench.
  put(block(BENCH.wide, BENCH.thick, BENCH.long, 0.004), looks.top, BENCH.x, -BENCH.thick / 2, 0);
  const [rows, columns] = [Math.floor(BENCH.wide / GRID) - 1, Math.floor(BENCH.long / GRID) - 1];
  const holes = new InstancedMesh(new CircleGeometry(0.0033, 14).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#0b0d0e', roughness: 0.8 }), rows * columns);
  const at = new Matrix4();
  for (let i = 0; i < rows * columns; i++) {
    holes.setMatrixAt(i, at.makeTranslation(BENCH.x + ((i % rows) - (rows - 1) / 2) * GRID, 0.0002, (Math.floor(i / rows) - (columns - 1) / 2) * GRID));
  }
  root.add(holes);
  for (const x of [-0.14, 0.7]) for (const z of [-0.72, 0.72]) put(block(0.045, 0.71, 0.045), looks.frame, x, FLOOR + 0.355, z);
  for (const z of [-0.72, 0.72]) put(block(0.8, 0.045, 0.045), looks.frame, 0.28, FLOOR + 0.12, z);
  // The plate under the robot.
  put(block(0.32, 0.012, 0.32, 0.004), looks.frame, -0.04, 0.0002, 0).scale.y = 0.02;

  // Behind the bench, out of focus: a cupboard, shelves, instruments.
  put(block(0.5, 0.9, 1.5, 0.01), looks.white, -1.6, FLOOR + 0.45, -1.35);
  put(block(0.5, 0.9, 1.1, 0.01), looks.dark, -1.6, FLOOR + 0.45, 1.3);
  for (const y of [0.78, 1.12]) put(block(0.3, 0.022, 2.6), looks.frame, -1.73, y, 0.3);
  [[-0.7, 0.3, 'blue'], [-0.33, 0.22, 'white'], [0.05, 0.26, 'dark'], [0.6, 0.18, 'blue'], [0.95, 0.24, 'white'], [1.3, 0.2, 'blue']].forEach(([z, h, look], i) => {
    put(block(0.22, h, 0.24 + 0.03 * (i % 3), 0.012), looks[look], -1.73, 0.791 + h / 2, z);
    if (i % 2) put(block(0.2, h * 0.8, 0.28, 0.012), looks[i % 4 === 1 ? 'dark' : 'white'], -1.73, 1.131 + h * 0.4, z - 0.4);
  });
  // An oscilloscope and a screen that shows no readings, only a glow.
  for (const [z, w, h, color] of [[-1.35, 0.46, 0.28, '#1c5c74'], [1.25, 0.3, 0.17, '#1f6b58']]) {
    put(block(0.12, h + 0.04, w + 0.04, 0.01), looks.dark, -1.6, 0.16 + h / 2, z);
    const glow = new Mesh(new PlaneGeometry(w, h).rotateY(Math.PI / 2), new MeshBasicMaterial({ color }));
    glow.position.set(-1.539, 0.16 + h / 2, z);
    root.add(glow);
  }

  // Lamps: a warm one over the work, cool light from behind, a little from the front.
  const lamp = (color, power, from, to, angle, shadow) => {
    const l = new SpotLight(color, power, 0, angle, 0.75);
    l.position.set(...from);
    l.target.position.set(...to);
    l.castShadow = shadow;
    if (shadow) {
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.camera.near = 0.5;
      l.shadow.camera.far = 4;
      l.shadow.bias = -0.0002;
      l.shadow.normalBias = 0.002;
      l.shadow.radius = 4;
    }
    root.add(l, l.target);
  };
  lamp('#ffe6c2', 14, [0.95, 1.55, 0.75], [0.4, 0.1, 0], 0.5, true);
  lamp('#9fdcff', 10, [-1.2, 1.5, -1.6], [0.2, 0.25, 0], 0.55, false);
  lamp('#dfe9ef', 3, [1.7, 0.9, -0.9], [0.3, 0.2, 0], 0.6, false);
  lamp('#bfe0ee', 9, [0.4, 2.1, 0.2], [-1.8, 0.2, 0.1], 0.95, false);
  for (const [x, z] of [[0.95, 0.75], [0.3, -1]]) { // ceiling panels, seen in what shines
    const panel = new Mesh(new PlaneGeometry(0.9, 0.35).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: new Color('#fff1dc').multiplyScalar(5) }));
    panel.position.set(x, 1.95, z);
    root.add(panel);
  }
  root.traverse((o) => { o.renderOrder = 1; }); // drawn after the robot, so what it hides costs nothing
  return root;
}

/** Lets shiny things mirror the lab around them. Call once, before the robot is added. */
export function reflectLab(renderer, scene) {
  const maker = new PMREMGenerator(renderer);
  scene.environment = maker.fromScene(scene, 0.01, 0.05, 20, { position: new Vector3(0.5, 0.35, 0) }).texture;
  scene.environmentIntensity = 0.75;
  maker.dispose();
}
