// Models the operating room. Positions follow the VA design guide, room ORRB1, plans 4-128 and 4-129,
// read off the drawing to within a few centimetres. Shapes of equipment are our own generic designs, not products.
import { CatmullRomCurve3, Vector3 } from 'three';
import { CART, ROOM, TABLE } from '../src/theatre-layout.js';
import { Parts } from './room-parts.js';

const { width: W, length: L, height: H } = ROOM;
const E = W / 2; // east wall
const S = L / 2; // south wall
const Q = Math.PI / 2;

// colour, roughness, metalness, [emission in bright mode, emission in dimmed mode]
export const MATERIALS = {
  floor: ['#46535e', 0.32, 0],
  cove: ['#2b3741', 0.4, 0],
  wall: ['#5d7181', 0.7, 0],
  wallLow: ['#43555f', 0.55, 0],
  trim: ['#22303a', 0.45, 0],
  accent: ['#2fb4d6', 0.4, 0, [0.35, 1.5]],
  ceiling: ['#a3adb5', 0.9, 0],
  diffuser: ['#cfd6da', 0.8, 0],
  led: ['#ffffff', 0.5, 0, [44, 0.5]],
  can: ['#ffffff', 0.5, 0, [110, 1]],
  lampFace: ['#fffaf0', 0.4, 0, [3, 5]],
  door: ['#7f8c96', 0.45, 0],
  steel: ['#c3cace', 0.28, 0.95],
  darkSteel: ['#6d767c', 0.35, 0.9],
  white: ['#dfe4e6', 0.38, 0],
  cream: ['#c9ced1', 0.42, 0],
  greyPlastic: ['#59636b', 0.5, 0],
  darkPlastic: ['#262d33', 0.45, 0],
  blackGloss: ['#0c0f12', 0.18, 0],
  rubber: ['#17191b', 0.85, 0],
  pad: ['#1b2024', 0.6, 0],
  drape: ['#24597d', 0.95, 0],
  drapeLight: ['#4f8bb0', 0.95, 0],
  capCloth: ['#86b9d2', 0.95, 0],
  tape: ['#ece7da', 0.85, 0],
  paper: ['#e6e6e0', 0.9, 0],
  red: ['#b3261e', 0.45, 0],
  yellow: ['#d9a514', 0.5, 0],
  green: ['#2c8a57', 0.45, 0],
  blue: ['#2b62ab', 0.45, 0],
  clearPlastic: ['#a9bcc6', 0.2, 0],
  bagRed: ['#a02a24', 0.5, 0],
  robotCover: ['#94928b', 0.42, 0], // the two colours of the robot's own covers
  robotSlate: ['#6b7073', 0.5, 0],
  indicator: ['#54e08a', 0.4, 0, [1.5, 2]],
  glass: ['#9fc4d2', 0.06, 0],
};

export function buildRoom(figure) {
  const p = new Parts();
  shell(p);
  ceiling(p);
  northWall(p);
  eastWall(p);
  southWall(p);
  westWall(p);
  tableAndPatient(p, figure);
  sterileField(p);
  anaesthesia(p);
  console_(p);
  videoCart(p);
  booms(p);
  cartBase(p);
  return p;
}

// ---------------------------------------------------------------- shell

const DOOR = { x0: 1.02, x1: 3.13, depth: 0.98 }; // the double door sits in an alcove on the north side

function shell(p) {
  p.sheet('floor', 160, 170, (u, v) => [-E + u * W, 0, -S + v * L]);
  p.sheet('floor', 40, 20, (u, v) => [DOOR.x0 + u * (DOOR.x1 - DOOR.x0), 0, -S - DOOR.depth + v * DOOR.depth]);
  p.sheet('ceiling', 80, 86, (u, v) => [E - u * W, H, -S + v * L]);
  p.sheet('ceiling', 20, 10, (u, v) => [DOOR.x1 - u * (DOOR.x1 - DOOR.x0), H, -S - DOOR.depth + v * DOOR.depth]);

  // Walls run anticlockwise seen from above, so their inner side faces the room.
  const corner = 0.93;
  const run = [
    [[-E + corner, -S], [DOOR.x0, -S]],
    [[DOOR.x0, -S], [DOOR.x0, -S - DOOR.depth]],
    [[DOOR.x0, -S - DOOR.depth], [DOOR.x1, -S - DOOR.depth]],
    [[DOOR.x1, -S - DOOR.depth], [DOOR.x1, -S]],
    [[E - corner, -S], [E, -S + corner]],
    [[E, -S + corner], [E, 1.27]],
    [[E, 1.27], [E - 0.6, 1.27]],
    [[E - 0.6, 3.82], [E, 3.82]],
    [[E - 0.6, 1.27], [E - 0.6, 3.82], 2.28],
    [[E - 0.6, 3.82], [E - 0.6, S]],
    [[E - 0.6, S], [-E + corner, S]],
    [[-E + corner, S], [-E, S - corner]],
    [[-E, S - corner], [-E, -S + corner]],
    [[-E, -S + corner], [-E + corner, -S]],
  ];
  for (const [[ax, az], [bx, bz], from = 0] of run) {
    const length = Math.hypot(bx - ax, bz - az);
    const columns = Math.max(2, Math.round(length / 0.09));
    const level = (y0, y1, m, out = 0) => {
      const nx = -(bz - az) / length;
      const nz = (bx - ax) / length;
      p.sheet(m, columns, Math.max(1, Math.round((y1 - y0) / 0.09)), (u, v) => [
        ax + (bx - ax) * u + nx * out, y1 - (y1 - y0) * v, az + (bz - az) * u + nz * out]);
    };
    if (from) { level(from, H, 'wall'); continue; }
    level(1.24, H, 'wall');
    level(0.15, 1.2, 'wallLow');
    level(1.2, 1.24, 'accent', 0.006);
    level(0.02, 0.15, 'cove', 0.004); // integral base, at least 152 mm, from the room data sheet
    level(0, 0.02, 'cove', 0.012);
    p.solids.push([(ax + bx) / 2, (az + bz) / 2, length / 2, 0.02, -Math.atan2(bz - az, bx - ax)].map((v) => +v.toFixed(3)));
  }
  p.solids.push([E - 0.3, 2.545, 0.3, 1.28, 0]); // glass cabinets
  // Low return-air grilles on the corner walls.
  for (const [x, z, turn] of [[-E + corner / 2, -S + corner / 2, Q / 2], [E - corner / 2, -S + corner / 2, -Q / 2], [-E + corner / 2, S - corner / 2, 3 * Q / 2]]) {
    p.at(x, 0, z, turn, () => {
      p.box('white', 0.26, 0.62, 0.02, 0, 0.5, 0.01);
      for (let i = 0; i < 17; i++) p.box('greyPlastic', 0.22, 0.012, 0.02, 0, 0.23 + i * 0.034, 0.022, 0, 0.5);
    });
  }
}

function doorLeaf(p, width, height, hinge) {
  p.box('door', width - 0.008, height - 0.01, 0.05, 0, height / 2, 0, 0.004);
  p.box('trim', 0.2, 0.78, 0.054, -hinge * (width / 2 - 0.2), 1.55, 0, 0.004); // narrow view window
  p.box('glass', 0.16, 0.74, 0.058, -hinge * (width / 2 - 0.2), 1.55, 0, 0);
  p.box('steel', width - 0.06, 0.28, 0.006, 0, 0.19, 0.028, 0); // kick plate
  p.box('steel', 0.09, 0.32, 0.006, -hinge * (width / 2 - 0.08), 1.05, 0.028, 0); // push plate
  p.cyl('steel', 0.012, 0.3, -hinge * (width / 2 - 0.08), 1.05, 0.075);
  for (const y of [0.92, 1.18]) p.cyl('steel', 0.008, 0.05, -hinge * (width / 2 - 0.08), y, 0.05, Q);
  for (const y of [0.25, 1.07, 1.88]) p.cyl('steel', 0.011, 0.1, hinge * (width / 2 - 0.002), y, 0.03);
}

function frame(p, width, height) {
  for (const x of [-1, 1]) p.box('trim', 0.07, height + 0.07, 0.1, x * (width / 2 + 0.035), (height + 0.07) / 2, 0);
  p.box('trim', width + 0.14, 0.07, 0.1, 0, height + 0.035, 0);
}

// ---------------------------------------------------------------- ceiling

function ceiling(p) {
  // Clean-air array over the sterile field: 4 by 3 diffusers with LED strips between them.
  const [x0, x1, z0, z1] = [-1.7, 1.44, -1.06, 1.87];
  const y = H - 0.012;
  p.box('steel', x1 - x0 + 0.1, 0.03, z1 - z0 + 0.1, (x0 + x1) / 2, H - 0.005, (z0 + z1) / 2, 0);
  const cw = (x1 - x0) / 4;
  const cd = (z1 - z0) / 3;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const [cx, cz] = [x0 + (i + 0.5) * cw, z0 + (j + 0.5) * cd];
      p.sheet('diffuser', 6, 6, (u, v) => [cx + (0.5 - u) * (cw - 0.1), y - 0.012, cz + (v - 0.5) * (cd - 0.1)]);
      for (let k = 1; k < 8; k++) p.box('greyPlastic', cw - 0.12, 0.002, 0.004, cx, y - 0.013, cz + (k / 8 - 0.5) * (cd - 0.1), 0);
    }
  }
  const strip = (m, w, d, x, z) => p.sheet(m, Math.max(1, Math.round(w / 0.4)), Math.max(1, Math.round(d / 0.4)), (u, v) => [x + (0.5 - u) * w, y - 0.016, z + (v - 0.5) * d]);
  for (let i = 0; i <= 4; i++) strip('led', 0.05, z1 - z0 - 0.06, x0 + i * cw, (z0 + z1) / 2);
  for (let j = 0; j <= 3; j++) strip('led', x1 - x0 - 0.06, 0.05, (x0 + x1) / 2, z0 + j * cd);
  // Four dimmable strips with round lamps, one along each side of the room.
  for (const [x, z, turn] of [[-0.13, -3.16, 0], [-0.13, 3.46, 0], [-3.62, 0.42, Q], [3.29, 0.42, Q]]) {
    p.at(x, H, z, turn, () => {
      p.box('trim', 2.45, 0.03, 0.07, 0, -0.012, 0);
      for (const i of [-1.5, -0.5, 0.5, 1.5]) {
        p.cyl('white', 0.085, 0.05, i * 0.61, -0.03, 0);
        p.cyl('can', 0.066, 0.01, i * 0.61, -0.055, 0);
      }
    });
  }
  // Patient lift rails.
  for (const x of [-1.78, 1.52]) p.box('white', 0.06, 0.08, 3.2, x, H - 0.05, 0.4);
  for (const [x, z] of [[-2.6, -2.2], [2.5, -1.8], [-2.6, 2.6], [2.2, 2.9], [0.1, -2.5]]) { // sprinklers
    p.cyl('steel', 0.035, 0.012, x, H - 0.006, z);
    p.cyl('steel', 0.008, 0.05, x, H - 0.03, z);
    p.cyl('steel', 0.016, 0.003, x, H - 0.055, z);
  }
}

// ---------------------------------------------------------------- walls

function outlets(p, xs, y = 0.42) {
  for (const x of xs) {
    p.box('red', 0.075, 0.12, 0.008, x, y, 0.004, 0);
    for (const dy of [-0.025, 0.025]) p.box('darkPlastic', 0.03, 0.028, 0.01, x, y + dy, 0.005, 0);
  }
}

function gloveBoxes(p, x, y) {
  p.box('steel', 0.4, 0.27, 0.015, x, y, 0.01);
  for (const [i, m] of ['blue', 'drapeLight', 'white'].entries()) {
    p.box(m, 0.12, 0.24, 0.09, x + (i - 1) * 0.128, y, 0.06);
    p.box('paper', 0.045, 0.11, 0.004, x + (i - 1) * 0.128, y, 0.107, 0);
  }
}

function northWall(p) {
  // Double door, 6 x 7 feet, on the alcove's outer wall.
  p.at((DOOR.x0 + DOOR.x1) / 2, 0, -S - DOOR.depth + 0.05, 0, () => {
    frame(p, 1.83, 2.13);
    p.at(-0.457, 0, 0, 0, () => doorLeaf(p, 0.914, 2.13, -1));
    p.at(0.457, 0, 0, 0, () => doorLeaf(p, 0.914, 2.13, 1));
    p.box('white', 0.9, 0.09, 0.08, 0, 2.27, 0.03); // automatic opener
    p.box('greyPlastic', 0.12, 0.12, 0.03, 1.0, 1.05, 0.0);
  });
  p.at(0, 0, -S, 0, () => {
    // Two large wall monitors, 55 to 65 inches.
    for (const [i, x] of [-2.44, -0.99].entries()) {
      p.box('darkPlastic', 0.5, 0.4, 0.06, x, 1.95, 0.03);
      p.screen(i ? 'camera' : 'plan', 1.35, 0.76, x, 1.95, 0.1, 0.014);
    }
    p.cyl('white', 0.165, 0.035, 0.02, 2.15, 0.02, Q);
    p.screen('clock', 0.29, 0.29, 0.02, 2.15, 0.039, 0);
    p.screen('timer', 0.3, 0.13, 0.42, 2.14, 0.05, 0.014);
    // Sharps box and gloves.
    p.box('steel', 0.24, 0.3, 0.012, -0.39, 1.13, 0.006);
    p.box('red', 0.2, 0.22, 0.13, -0.39, 1.12, 0.075, 0.02);
    p.box('clearPlastic', 0.21, 0.05, 0.14, -0.39, 1.255, 0.075, 0.01);
    gloveBoxes(p, 0.02, 1.14);
    for (const x of [0.35, 0.55]) { p.box('white', 0.1, 0.11, 0.025, x, 1.12, 0.012); p.box('blackGloss', 0.06, 0.03, 0.004, x, 1.135, 0.026, 0); }
    outlets(p, [-1.9, -1.65, -1.4, -1.15]);
  });
}

function eastWall(p) {
  p.at(E, 0, 0, -Q, () => { // local x runs south
    const at = (z) => z;
    // Isolated power panel.
    p.box('steel', 0.8, 1.8, 0.03, at(-2.9), 1.36, 0.015);
    p.box('cream', 0.74, 1.74, 0.02, at(-2.9), 1.36, 0.035);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { p.box('red', 0.09, 0.12, 0.01, -3.14 + i * 0.16, 0.8 + j * 0.2, 0.048, 0); p.box('darkPlastic', 0.035, 0.07, 0.012, -3.14 + i * 0.16, 0.8 + j * 0.2, 0.05, 0); }
    p.box('blackGloss', 0.3, 0.16, 0.012, at(-2.9), 1.95, 0.048, 0);
    p.box('indicator', 0.02, 0.02, 0.01, at(-2.65), 1.95, 0.05, 0);
    // Whiteboard.
    p.box('steel', 1.24, 0.94, 0.02, -0.53, 1.37, 0.01);
    p.screen('board', 1.2, 0.9, -0.53, 1.37, 0.022, 0);
    p.box('steel', 1.1, 0.015, 0.06, -0.53, 0.9, 0.04, 0);
    for (const [i, m] of ['blue', 'red', 'darkPlastic'].entries()) p.cyl(m, 0.008, 0.12, -0.8 + i * 0.16, 0.915, 0.045, 0, Q);
    // Telephone.
    p.box('white', 0.17, 0.22, 0.05, 0.26, 1.32, 0.025, 0.015);
    p.box('white', 0.05, 0.21, 0.04, 0.2, 1.32, 0.07, 0.015);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) p.box('greyPlastic', 0.018, 0.014, 0.006, 0.255 + i * 0.026, 1.26 + j * 0.024, 0.052, 0);
    p.box('blackGloss', 0.07, 0.03, 0.004, 0.28, 1.385, 0.052, 0);
    p.tube('darkPlastic', [[0.2, 1.21, 0.07], [0.19, 1.02, 0.06], [0.24, 0.98, 0.05], [0.26, 1.2, 0.03]], 0.005);
    outlets(p, [-2.05, -1.8, -1.55, -1.3]);
  });
  // Glass-door instrument cabinets, built in.
  p.at(E - 0.6, 0, 2.545, -Q, () => {
    p.box('cream', 2.5, 2.27, 0.02, 0, 1.14, -0.58, 0);
    p.box('cream', 2.5, 0.12, 0.58, 0, 0.06, -0.29);
    p.box('cream', 2.5, 0.05, 0.58, 0, 2.25, -0.29);
    for (const x of [-1.24, 0, 1.24]) p.box('cream', 0.04, 2.27, 0.58, x, 1.14, -0.29);
    for (let s = 0; s < 6; s++) {
      const y = 0.42 + s * 0.32;
      for (const x of [-0.627, 0.627]) p.box('steel', 1.2, 0.012, 0.5, x, y, -0.3, 0);
      for (let i = 0; i < 13; i++) {
        const seed = Math.abs(Math.sin(i * 12.9 + s * 78.2)) ;
        if (seed < 0.14) continue;
        const h = 0.09 + 0.15 * seed;
        const m = ['blue', 'white', 'drapeLight', 'paper', 'steel', 'green', 'white', 'greyPlastic'][Math.floor(seed * 997) % 8];
        p.box(m, 0.11 + 0.05 * ((seed * 31) % 1), h, 0.28, -1.15 + i * 0.19 + (i > 5 ? 0.04 : 0), y + 0.006 + h / 2, -0.26);
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = -0.945 + i * 0.63;
      for (const dx of [-0.285, 0.285]) p.box('white', 0.05, 2.1, 0.03, x + dx, 1.17, 0.005);
      for (const y of [0.15, 2.19]) p.box('white', 0.62, 0.06, 0.03, x, y, 0.005);
      p.box('glass', 0.52, 1.98, 0.006, x, 1.17, 0.005, 0);
      p.cyl('steel', 0.009, 0.26, x + (i % 2 ? -0.27 : 0.27), 1.15, 0.05);
    }
  });
  // Automatic medicine cabinet.
  p.item(3.68, 0.79, -Q, 0.83, 0.72, () => {
    p.box('white', 0.83, 1.02, 0.7, 0, 0.58, 0, 0.02);
    for (let i = 0; i < 8; i++) { p.box('cream', 0.77, 0.105, 0.02, 0, 0.15 + i * 0.118, 0.355); p.box('steel', 0.3, 0.014, 0.02, 0, 0.18 + i * 0.118, 0.372, 0); p.box('indicator', 0.01, 0.01, 0.004, 0.34, 0.18 + i * 0.118, 0.367, 0); }
    p.box('greyPlastic', 0.83, 0.03, 0.7, 0, 1.1, 0);
    p.screen('drugs', 0.36, 0.24, 0, 1.32, -0.1, 0.014);
    p.box('darkPlastic', 0.06, 0.12, 0.04, 0, 1.15, -0.13);
    p.box('darkPlastic', 0.4, 0.02, 0.15, 0, 1.13, 0.15);
    p.casters(0.7, 0.55, 0.035);
  });
  // Stainless shelf, back table and stool.
  p.item(3.88, -2.0, -Q, 0.76, 0.32, () => shelfRack(p, 0.76, 0.32, 0.8, 4));
  p.item(3.8, -1.33, -Q, 0.45, 0.5, () => { shelfRack(p, 0.42, 0.45, 0.9, 3); instruments(p, 0.36, 0.38, 0.91, 5); });
  p.item(3.52, -0.5, 0.4, 0.42, 0.42, () => stool(p, true));
}

function southWall(p) {
  p.at(2.75, 0, S - 0.05, Math.PI, () => { frame(p, 1.22, 2.13); doorLeaf(p, 1.22, 2.13, 1); });
  p.solids.push([2.75, S, 0.7, 0.05, 0]);
  p.at(0, 0, S, Math.PI, () => {
    gloveBoxes(p, -1.45, 1.14);
    p.box('steel', 0.8, 1.8, 0.03, 2.5, 1.36, 0.015); // second isolated power panel
    p.box('cream', 0.74, 1.74, 0.02, 2.5, 1.36, 0.035);
    p.box('blackGloss', 0.3, 0.16, 0.012, 2.5, 1.95, 0.048, 0);
    p.box('indicator', 0.02, 0.02, 0.01, 2.25, 1.95, 0.05, 0);
    outlets(p, [0.95, 0.75, 0.55, 0.35], 0.42);
    // Patient transfer board, hung on the wall.
    p.box('yellow', 0.5, 1.62, 0.03, 1.62, 1.05, 0.03, 0.014);
    for (const y of [0.5, 1.05, 1.6]) for (const x of [1.42, 1.82]) p.box('darkPlastic', 0.025, 0.11, 0.034, x, y, 0.032);
  });
  p.item(-0.92, 4.02, Math.PI, 0.56, 0.45, () => { // waste cart with pedal
    p.box('cream', 0.54, 0.72, 0.43, 0, 0.5, 0, 0.04);
    p.box('red', 0.56, 0.06, 0.45, 0, 0.89, 0, 0.025);
    p.box('yellow', 0.2, 0.2, 0.004, 0, 0.6, 0.217, 0);
    p.box('steel', 0.24, 0.02, 0.08, 0, 0.09, 0.24);
    p.casters(0.44, 0.33, 0.045);
  });
  p.item(-0.18, 4.05, Math.PI, 0.84, 0.42, () => basinStand(p, 2));
  p.item(0.57, 3.98, Math.PI, 0.5, 0.55, () => { // suction rover
    p.box('white', 0.48, 0.42, 0.52, 0, 0.32, 0, 0.05);
    p.box('greyPlastic', 0.44, 0.05, 0.46, 0, 0.55, 0);
    p.cyl('clearPlastic', 0.13, 0.42, 0, 0.78, -0.05);
    p.cyl('bagRed', 0.122, 0.12, 0, 0.65, -0.05);
    p.cyl('greyPlastic', 0.14, 0.05, 0, 1.01, -0.05);
    p.cyl('darkPlastic', 0.03, 0.16, 0, 1.11, -0.05);
    p.screen('suction', 0.13, 0.08, 0, 0.42, 0.268, 0.01);
    p.tube('clearPlastic', [[0.05, 1.0, 0.05], [0.25, 1.05, 0.12], [0.28, 0.7, 0.2], [0.2, 0.56, 0.18]], 0.01);
    p.casters(0.4, 0.42, 0.05);
  });
}

function westWall(p) {
  p.at(-E, 0, 0, Q, () => outlets(p, [0.4, 0.15, -0.1, -0.35]));
  for (const z of [-2.62, -1.16]) { // closed surgical case carts
    p.item(-3.68, z, Q, 1.34, 0.72, () => {
      p.box('steel', 1.32, 1.15, 0.7, 0, 0.74, 0, 0.012);
      p.box('darkSteel', 0.008, 1.08, 0.006, 0, 0.74, 0.352, 0);
      for (const x of [-0.05, 0.05]) p.cyl('darkSteel', 0.01, 0.3, x, 0.8, 0.38);
      p.box('darkSteel', 1.34, 0.03, 0.72, 0, 1.33, 0);
      p.cyl('steel', 0.014, 0.6, 0.71, 1.0, 0, Q);
      p.box('paper', 0.16, 0.1, 0.003, -0.4, 1.1, 0.352, 0);
      p.casters(1.18, 0.56, 0.065);
    });
  }
  for (const [x, z, m] of [[-3.85, -0.19, 'bagRed'], [-3.5, -0.19, 'steel']]) { // kick pails
    p.item(x, z, 0, 0.36, 0.36, () => {
      p.lathe('steel', [[0.11, 0.09], [0.15, 0.34], [0.16, 0.345], [0.155, 0.35], [0.145, 0.33], [0.105, 0.1], [0, 0.1]]);
      p.lathe(m, [[0.1, 0.12], [0.148, 0.34], [0.175, 0.355], [0.17, 0.3]]);
      p.ring('steel', 0.17, 0.01, 0, 0.17, 0, Q);
      for (let i = 0; i < 4; i++) p.at(0, 0, 0, i * Q, () => p.caster(0, 0.17, 0.028));
    });
  }
  p.item(-3.76, 0.25, Q, 0.46, 0.5, () => { shelfRack(p, 0.44, 0.48, 0.86, 2); p.box('drapeLight', 0.34, 0.09, 0.3, 0, 0.92, 0, 0.03); p.box('paper', 0.3, 0.06, 0.26, 0, 1.0, 0, 0.02); });
  p.item(-3.7, 0.79, Q, 0.5, 0.62, () => { // infectious waste frame
    for (const x of [-0.22, 0.22]) for (const z of [-0.27, 0.27]) p.cyl('steel', 0.012, 0.78, x, 0.48, z);
    p.box('bagRed', 0.4, 0.66, 0.5, 0, 0.46, 0, 0.09);
    p.box('red', 0.48, 0.035, 0.6, 0, 0.89, 0, 0.015);
    p.casters(0.44, 0.54, 0.04);
  });
  for (const z of [1.42, 2.1]) { // linen hampers
    p.item(-3.72, z, Q, 0.56, 0.56, () => {
      p.ring('steel', 0.25, 0.013, 0, 0.88, 0, Q);
      p.ring('steel', 0.24, 0.011, 0, 0.12, 0, Q);
      for (let i = 0; i < 4; i++) p.at(0, 0, 0, i * Q + 0.78, () => { p.cyl('steel', 0.011, 0.78, 0, 0.49, 0.25); p.caster(0, 0.24, 0.04); });
      p.sheet('blue', 40, 12, (u, v) => {
        const a = u * 2 * Math.PI;
        const r = 0.24 - 0.02 * Math.sin(v * 3) + 0.012 * v * Math.sin(a * 9);
        return [Math.cos(a) * r, 0.88 - v * 0.7, -Math.sin(a) * r];
      });
      p.lathe('white', [[0, 0.93], [0.2, 0.925], [0.27, 0.9], [0.27, 0.885]]);
    });
  }
  p.item(-3.66, 3.02, Q, 0.813, 0.56, () => { // emergency cart with defibrillator, 66 x 32 x 22 inches with its top gear
    p.box('red', 0.8, 0.86, 0.54, 0, 0.56, 0, 0.02);
    for (let i = 0; i < 6; i++) { p.box('red', 0.72, 0.125, 0.02, 0, 0.21 + i * 0.137, 0.275); p.box('steel', 0.34, 0.014, 0.022, 0, 0.245 + i * 0.137, 0.29, 0); }
    p.box('cream', 0.82, 0.03, 0.57, 0, 1.0, 0);
    p.box('greyPlastic', 0.34, 0.26, 0.24, -0.16, 1.145, 0.02, 0.03);
    p.screen('defib', 0.17, 0.12, -0.2, 1.17, 0.147, 0.006);
    p.box('yellow', 0.05, 0.05, 0.01, -0.04, 1.2, 0.142, 0);
    p.box('red', 0.05, 0.05, 0.01, -0.04, 1.12, 0.142, 0);
    p.cyl('steel', 0.011, 0.72, 0.36, 1.35, -0.22);
    for (const x of [-0.06, 0.06]) p.tube('steel', [[0.36, 1.7, -0.22], [0.36 + x, 1.71, -0.22], [0.36 + 1.4 * x, 1.68, -0.22]], 0.005);
    p.cyl('green', 0.055, 0.5, 0.46, 0.55, -0.1);
    p.ball('green', 0.055, 0.46, 0.8, -0.1);
    p.casters(0.68, 0.42, 0.06);
  });
}

// ---------------------------------------------------------------- reusable furniture

function shelfRack(p, w, d, h, shelves) {
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.cyl('steel', 0.011, h - 0.06, x * (w / 2 - 0.02), h / 2 + 0.03, z * (d / 2 - 0.02));
  for (let i = 0; i < shelves; i++) p.box('steel', w, 0.02, d, 0, 0.2 + (i * (h - 0.21)) / (shelves - 1), 0, 0.008);
  p.casters(w - 0.06, d - 0.06, 0.032);
}

function stool(p, back = false) {
  p.lathe('pad', [[0, 0.6], [0.15, 0.6], [0.185, 0.585], [0.19, 0.56], [0.175, 0.54], [0, 0.535]]);
  p.cyl('steel', 0.022, 0.36, 0, 0.37, 0);
  p.cyl('darkPlastic', 0.034, 0.18, 0, 0.24, 0);
  p.ring('steel', 0.17, 0.009, 0, 0.27, 0, Q);
  for (let i = 0; i < 5; i++) p.at(0, 0, 0, (i * 2 * Math.PI) / 5, () => { p.box('steel', 0.035, 0.028, 0.25, 0, 0.115, 0.13, 0.01, 0.12); p.caster(0, 0.25, 0.032); });
  if (!back) return;
  p.tube('steel', [[0, 0.53, -0.1], [0, 0.55, -0.22], [0, 0.72, -0.25], [0, 0.88, -0.22]], 0.012);
  p.box('pad', 0.34, 0.17, 0.045, 0, 0.9, -0.21, 0.022);
}

function mayo(p) {
  for (const x of [-0.19, 0.19]) { p.box('steel', 0.03, 0.03, 0.46, x, 0.075, 0, 0.01); for (const z of [-0.2, 0.2]) p.caster(x, z, 0.026); }
  p.box('steel', 0.4, 0.03, 0.03, 0, 0.075, -0.2, 0.01);
  p.cyl('steel', 0.016, 0.9, 0.19, 0.52, -0.2);
  p.box('steel', 0.03, 0.025, 0.3, 0.19, 0.97, -0.07);
  p.box('steel', 0.48, 0.012, 0.36, 0, 0.99, 0, 0);
  for (const z of [-0.18, 0.18]) p.box('steel', 0.48, 0.03, 0.008, 0, 1.0, z, 0);
  for (const x of [-0.24, 0.24]) p.box('steel', 0.008, 0.03, 0.36, x, 1.0, 0, 0);
  p.box('drape', 0.45, 0.008, 0.33, 0, 1.0, 0, 0);
  instruments(p, 0.36, 0.26, 1.008, 6);
}

/** A row of simple steel hand instruments: two crossed shanks, finger rings, and tips. */
function instruments(p, w, d, y, count) {
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / count;
    const long = d * (0.72 + 0.22 * Math.abs(Math.sin(i * 7.1)));
    p.at(x, y + 0.004, 0, 0.05 * Math.sin(i * 3.3), () => {
      if (i % 3 === 2) { // scalpel-like handle
        p.box('steel', 0.009, 0.005, long * 0.7, 0, 0, 0, 0);
        p.box('steel', 0.006, 0.002, long * 0.18, 0, 0, -long * 0.42, 0);
        return;
      }
      for (const s of [-1, 1]) {
        p.box('steel', 0.0045, 0.004, long * 0.8, s * 0.004, s * 0.001, 0, 0, 0, s * 0.055);
        p.ring('steel', 0.0115, 0.0022, s * 0.016, 0, long * 0.44, Q);
      }
      p.cyl('steel', 0.004, 0.008, 0, 0, -long * 0.12);
    });
  }
}

function basinStand(p, count) {
  const w = 0.42 * count;
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.cyl('steel', 0.011, 0.72, x * (w / 2 - 0.03), 0.44, z * 0.17);
  for (const z of [-0.17, 0.17]) for (const y of [0.18, 0.79]) p.cyl('steel', 0.009, w - 0.06, 0, y, z, 0, Q);
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * 0.42;
    p.ring('steel', 0.185, 0.009, x, 0.8, 0, Q);
    p.lathe('steel', [[0, 0.68], [0.09, 0.68], [0.155, 0.73], [0.18, 0.81], [0.197, 0.815], [0.197, 0.82], [0.176, 0.818], [0.15, 0.735], [0.088, 0.687], [0, 0.687]], x);
  }
  p.casters(w - 0.06, 0.34, 0.032);
}

function ivStand(p, pumps = 1) {
  for (let i = 0; i < 5; i++) p.at(0, 0, 0, (i * 2 * Math.PI) / 5, () => { p.box('steel', 0.03, 0.025, 0.27, 0, 0.1, 0.14, 0.01, 0.1); p.caster(0, 0.27, 0.03); });
  p.cyl('steel', 0.013, 1.86, 0, 1.03, 0);
  p.cyl('darkPlastic', 0.022, 0.07, 0, 1.2, 0);
  for (let i = 0; i < 4; i++) p.at(0, 0, 0, i * Q, () => p.tube('steel', [[0, 1.95, 0], [0.05, 1.97, 0], [0.1, 1.95, 0], [0.12, 1.97, 0]], 0.0045));
  for (const [x, m] of [[0.1, 'clearPlastic'], [-0.1, 'clearPlastic']]) {
    p.box(m, 0.1, 0.2, 0.035, x, 1.8, 0, 0.016);
    p.box('paper', 0.06, 0.08, 0.002, x, 1.8, 0.019, 0);
    p.cyl('clearPlastic', 0.011, 0.07, x, 1.63, 0);
    p.tube('clearPlastic', [[x, 1.6, 0], [x * 1.3, 1.35, 0.05], [x * 0.6, 1.15, 0.09]], 0.0028);
  }
  for (let i = 0; i < pumps; i++) {
    p.box('cream', 0.15, 0.2, 0.12, 0, 1.08 - i * 0.24, 0.075, 0.016);
    p.screen('pump', 0.09, 0.05, 0, 1.12 - i * 0.24, 0.139, 0.005);
    for (let k = 0; k < 6; k++) p.box('greyPlastic', 0.016, 0.012, 0.004, -0.03 + (k % 3) * 0.03, 1.05 - i * 0.24 - Math.floor(k / 3) * 0.02, 0.137, 0);
  }
}

/** One box of electronics, with a front panel, knobs and vents. */
function unit(p, w, h, d, y, seed, z = 0) {
  p.box(seed % 2 ? 'cream' : 'greyPlastic', w, h, d, 0, y + h / 2, z, 0.008);
  p.box('darkPlastic', w * 0.96, h * 0.8, 0.006, 0, y + h / 2, z + d / 2 + 0.001, 0);
  if (seed % 3 !== 1) p.screen('unit', w * 0.3, h * 0.5, -w * 0.25, y + h / 2, z + d / 2 + 0.006, 0);
  p.box('indicator', 0.008, 0.008, 0.004, w * 0.42, y + h * 0.7, z + d / 2 + 0.006, 0);
  for (let i = 0; i < 3; i++) p.cyl(i ? 'steel' : 'blue', 0.012, 0.014, w * (0.02 + i * 0.13), y + h / 2, z + d / 2 + 0.01, Q);
}

// ---------------------------------------------------------------- table and patient

const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

function tableAndPatient(p, figure) {
  const { x, z, top, length } = TABLE;
  p.solids.push([x, z, 0.38, length / 2 + 0.02, 0]);
  p.at(x, 0, z, 0, () => {
    p.box('darkSteel', 0.52, 0.1, 1.1, 0, 0.09, 0.05, 0.03);
    p.box('steel', 0.5, 0.012, 1.06, 0, 0.145, 0.05, 0);
    for (const s of [-1, 1]) for (const e of [-0.45, 0.55]) p.caster(s * 0.2, e, 0.04);
    for (const [w, h, y] of [[0.34, 0.18, 0.23], [0.3, 0.18, 0.37], [0.26, 0.14, 0.49]]) p.box('steel', w, h, w * 1.15, 0, y, 0.05, 0.02);
    p.box('darkSteel', 0.46, 0.05, 1.94, 0, top - 0.055, 0);
    for (const [from, to] of [[-1.02, -0.62], [-0.61, -0.16], [-0.15, 0.32], [0.33, 0.72], [0.73, 1.02]]) p.box('pad', 0.54, 0.07, to - from, 0, top + 0.02, (from + to) / 2, 0.025);
    for (const s of [-1, 1]) p.box('steel', 0.012, 0.03, 1.8, s * 0.285, top - 0.04, 0, 0);
  });

  // The drape: one cloth over the body, hanging down the sides and foot, and up over a bar as a screen at the head.
  const pad = top + 0.055;
  const half = 0.33;
  const foot = -0.5;
  const arm = figure.slice((v) => v.x < x - 0.35); // his left arm, out on the arm board
  const head = arm.low.z - 0.02;
  const height = figure.cloth(x - half, x + half, foot, head + 0.02, pad);
  const EDGE = 0.13; // half the width of the bare skin
  const stick = (dx, wz) => (figure.top(x + Math.sign(dx) * Math.min(Math.abs(dx), EDGE + 0.006), wz) ?? pad) + 0.004;
  const field = (dx, wz) => Math.abs(dx) < EDGE && wz > 0.55 && wz < head - 0.09;
  const reach = foot - 0.36;
  const across = (u) => (u - 0.5) * 1.42;
  const along = (v) => reach + v * (head - reach + 0.42);
  const place = (s, t) => {
    const overX = Math.max(0, Math.abs(s) - half);
    const overZ = Math.max(0, foot - t);
    const wall = Math.max(0, t - head);
    let dx = Math.sign(s) * Math.min(Math.abs(s), half);
    let wz = Math.min(head, Math.max(foot, t));
    let lie = height(x + dx, wz) + 0.008;
    const beside = Math.abs(dx) - EDGE;
    // The cloth is glued to the skin along the sides of the opening, so no gap shows.
    if (beside > -0.02 && beside < 0.07 && wz > 0.53 && wz < head - 0.07) lie = Math.min(lie, stick(dx, wz) + (lie - stick(dx, wz)) * smooth(0.012, 0.07, beside));
    let y = lie;
    const drop = Math.max(overX, overZ);
    if (drop > 0) {
      const fall = Math.min(1, drop / 0.3);
      const wave = Math.sin(t * 27 + 1.3 * Math.sin(t * 6)) + 0.5 * Math.sin(t * 51 + 2);
      const waveFoot = Math.sin(s * 25) + 0.5 * Math.sin(s * 47 + 1);
      const bend = 0.05 * (1 - Math.exp(-drop / 0.04));
      if (overX > 0) dx += Math.sign(s) * (bend + 0.016 * fall * wave + 0.4 * Math.min(overX, overZ));
      if (overZ > 0) wz -= bend + 0.016 * fall * waveFoot + 0.4 * Math.min(overX, overZ);
      y -= Math.max(0, drop - 0.03) + (lie - pad) * smooth(0, 0.12, drop);
    }
    if (wall > 0) {
      const rise = Math.min(1, wall / 0.42);
      const bar = 1.16 - 0.1 * overX;
      const low = y;
      y = low + (bar - low) * smooth(0, 1, rise ** 0.7);
      wz = head + 0.1 * rise + 0.01 * rise * (1 - rise) * 4 * Math.sin(s * 30);
    }
    if (!field(dx, wz)) y += 0.0035 * Math.sin(s * 21 + 4 * Math.sin(t * 5)) * Math.sin(t * 17 + 3 * Math.sin(s * 7)); // small creases
    return [x + dx, y, wz];
  };
  p.sheet((u, v) => {
    const [s, t] = [across(u), along(v)];
    if (field(s, t)) return null; // the operating field stays bare
    return Math.abs(s) < 0.18 && t > 0.515 && t < head - 0.055 ? 'drapeLight' : 'drape';
  }, 112, 150, (u, v) => place(across(u), along(v)));
  for (const s of [-1, 1]) p.tube('steel', [[x + s * 0.42, 1.165, head + 0.12], [x + s * 0.42, 1.0, head + 0.12], [x + s * 0.41, 0.9, head - 0.02], [x + s * 0.33, 0.62, head - 0.05]], 0.01); // bent around his arm
  p.cyl('steel', 0.01, 0.9, x, 1.165, head + 0.12, 0, Q);

  // Skin under the cloth is never seen, so it is left out.
  const seen = figure.points.map((v) => v.z > head - 0.3 || v.x < x - half || field(Math.abs(v.x - x) - 0.035, v.z) || field(v.x - x, v.z - 0.035) || field(v.x - x, v.z + 0.035));
  const index = figure.skin.index.array;
  const kept = [];
  for (let i = 0; i < index.length; i += 3) if (seen[index[i]] || seen[index[i + 1]] || seen[index[i + 2]]) kept.push(index[i], index[i + 1], index[i + 2]);
  figure.skin.setIndex(kept);

  headAndAirway(p, figure, pad);
  leftArm(p, figure, arm);
}

/** Pillow, cap, breathing tube with tape, and the hoses to the anaesthesia machine. */
function headAndAirway(p, figure, pad) {
  const { x } = TABLE;
  const skull = figure.slice((v) => v.z > figure.crown - 0.2 && Math.abs(v.x - x) < 0.12);
  p.box('white', 0.42, skull.low.y - pad + 0.03, 0.28, x, (skull.low.y + 0.03 + pad) / 2, figure.crown - 0.09, 0.03);
  // The cap follows the skull, puffed out, with a tight edge.
  const centre = new Vector3(x, skull.middle.y - 0.005, figure.crown - 0.105);
  const axis = new Vector3(0, -0.45, 1).normalize();
  const side = new Vector3(1, 0, 0);
  const front = new Vector3().crossVectors(axis, side);
  const edge = 1.27;
  p.sheet('capCloth', 84, 30, (u, v) => {
    const [turn, out] = [u * 2 * Math.PI, Math.max(0.004, v * edge)];
    const way = axis.clone().multiplyScalar(Math.cos(out)).addScaledVector(side, Math.sin(out) * Math.cos(turn)).addScaledVector(front, Math.sin(out) * Math.sin(turn));
    const puff = Math.sin(Math.PI * v ** 1.4);
    const folds = 0.0035 * Math.sin(turn * 21 + 2 * Math.sin(v * 9)) * v ** 2 + 0.003 * Math.sin(turn * 5 + v * 7) * puff;
    return centre.clone().addScaledVector(way, (figure.reach(centre, way) ?? 0.1) + 0.0045 + 0.013 * puff + folds).toArray();
  });

  const lips = figure.lips;
  const skin = (px, pz) => figure.top(px, pz) ?? lips.y;
  for (const [z, width] of [[lips.z + 0.013, 0.052], [lips.z - 0.016, 0.046]]) { // tape across the cheeks
    p.sheet('tape', 24, 4, (u, v) => [x + (u - 0.5) * 2 * width, skin(x + (u - 0.5) * 2 * width, z + (v - 0.5) * 0.013) + 0.0012, z + (v - 0.5) * 0.013]);
  }
  const mouth = [lips.x - 0.016, lips.y - 0.004, lips.z]; // the tube leaves at the left corner of his mouth
  p.tube('clearPlastic', [mouth, [mouth[0] - 0.003, mouth[1] + 0.03, mouth[2] + 0.002], [mouth[0] - 0.012, mouth[1] + 0.065, mouth[2] + 0.012]], 0.0048);
  const joint = [mouth[0] - 0.016, mouth[1] + 0.08, mouth[2] + 0.02];
  p.tube('blue', [[joint[0] + 0.004, joint[1] - 0.016, joint[2] - 0.006], joint, [joint[0] - 0.012, joint[1] + 0.014, joint[2] + 0.014]], 0.008);
  p.box('white', 0.03, 0.03, 0.022, joint[0] - 0.02, joint[1] + 0.018, joint[2] + 0.02, 0.008);
  for (const k of [0, 1]) { // ribbed hoses, resting beside the pillow on the way to the machine
    const path = [[joint[0] - 0.03, joint[1] + 0.022, joint[2] + 0.02 + k * 0.012], [x - 0.17, 0.92 + k * 0.012, 1.4 + k * 0.03], [x - 0.33, 0.77, 1.54 + k * 0.03], [x - 0.5, 0.73, 1.62 + k * 0.04], [-0.87, 0.72, 1.66 + k * 0.07]];
    p.tube('clearPlastic', path, 0.0105);
    const curve = new CatmullRomCurve3(path.map((q) => new Vector3(...q)));
    for (let i = 1; i < 90; i++) {
      const at = curve.getPointAt(i / 90);
      const way = curve.getTangentAt(i / 90);
      p.at(at.x, at.y, at.z, Math.atan2(way.x, way.z), () => p.hoop('clearPlastic', 0.011, 0.0022), -Math.asin(way.y));
    }
  }
  // Heart monitor stickers on the shoulders, with their leads.
  for (const [dx, m] of [[-0.12, 'yellow'], [0.12, 'red']]) {
    const z = lips.z - 0.17;
    const y = skin(x + dx, z);
    p.sheet('tape', 20, 3, (u, v) => { const [px, pz] = [x + dx + 0.018 * v * Math.cos(u * 2 * Math.PI), z - 0.018 * v * Math.sin(u * 2 * Math.PI)]; return [px, skin(px, pz) + 0.0015, pz]; });
    p.cyl(m, 0.006, 0.006, x + dx, y + 0.004, z, 0.35);
    p.tube(m, [[x + dx, y + 0.006, z], [x + dx * 1.7, y - 0.005, z + 0.09], [x + dx * 1.9, 0.75, z + 0.2], [x - 0.3, 0.69, 1.52], [x - 0.5, 0.45, 1.7], [-1.04, 0.62, 1.86]], 0.0016);
  }
}

/** Arm board, blood pressure cuff, drip and finger clip. */
function leftArm(p, figure, arm) {
  const { x } = TABLE;
  const mid = arm.middle.z;
  const end = arm.low.x;
  const forearm = figure.slice((v) => v.x < x - 0.5 && v.x > end + 0.2);
  const under = forearm.low.y + 0.012;
  const length = x - 0.27 - end + 0.05;
  p.box('pad', length, 0.05, 0.16, end - 0.05 + length / 2, under - 0.025, mid, 0.022);
  p.box('steel', length - 0.06, 0.012, 0.13, end - 0.02 + length / 2, under - 0.057, mid, 0);
  p.cyl('steel', 0.012, 0.2, x - 0.36, under - 0.06, mid, 0, Q);
  p.solids.push([+(end - 0.05 + length / 2).toFixed(3), +mid.toFixed(3), +(length / 2).toFixed(3), 0.09, 0]);

  const wrap = (m, from, to, gap) => { // a band that follows the arm
    const core = figure.slice((v) => v.x > from && v.x < to && v.x < x - 0.24 && v.z > mid - 0.12).middle;
    p.sheet(m, 40, 6, (u, v) => {
      const a = u * 2 * Math.PI;
      const way = new Vector3(0, Math.sin(a), Math.cos(a));
      const at = new Vector3(from + (to - from) * v, core.y, core.z);
      return at.addScaledVector(way, (figure.reach(at, way) ?? 0.05) + gap * (v > 0 && v < 1 ? 1 : 0.4)).toArray();
    });
  };
  wrap('blue', x - 0.42, x - 0.3, 0.008);
  wrap('tape', end + 0.24, end + 0.255, 0.0015);
  const hand = new Vector3(end + 0.27, 0, mid);
  hand.y = figure.top(hand.x, hand.z) ?? arm.high.y;
  p.sheet('tape', 8, 6, (u, v) => { const [px, pz] = [hand.x + (u - 0.5) * 0.05, hand.z + (v - 0.5) * 0.034]; return [px, (figure.top(px, pz) ?? hand.y - 0.02) + 0.0012, pz]; });
  p.tube('clearPlastic', [[hand.x, hand.y + 0.002, hand.z], [hand.x - 0.03, hand.y + 0.012, hand.z + 0.05], [hand.x + 0.02, hand.y - 0.05, hand.z + 0.12], [-0.8, 1.0, 1.36], [-0.75, 1.15, 1.35]], 0.0024);
  p.tube('greyPlastic', [[x - 0.36, under + 0.09, mid + 0.02], [x - 0.36, under + 0.05, mid + 0.09], [x - 0.42, 0.5, mid + 0.25], [-0.8, 0.4, 1.7], [-1.04, 0.5, 1.8]], 0.0035);
  const finger = figure.points.reduce((best, v) => (v.x < best.x ? v : best));
  p.box('white', 0.034, 0.02, 0.022, finger.x + 0.01, finger.y, finger.z, 0.008);
  p.tube('greyPlastic', [[finger.x - 0.006, finger.y, finger.z], [finger.x - 0.05, finger.y - 0.03, finger.z + 0.03], [-0.95, 0.42, 1.45], [-1.04, 0.56, 1.74]], 0.0018);
}

// ---------------------------------------------------------------- around the table

function sterileField(p) {
  for (const [x, z, turn] of [[1.64, -0.96, -Q], [1.64, -0.49, -Q], [-1.99, -0.66, Q]]) p.item(x, z, turn, 0.5, 0.48, () => mayo(p));
  // Two instrument tables, about 36 x 20 x 34 inches, draped.
  for (const [x, z, turn, count] of [[1.65, 0.25, -Q, 13], [-1.93, 0.75, Q, 15]]) {
    p.item(x, z, turn, 0.92, 0.52, () => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.cyl('steel', 0.013, 0.8, sx * 0.41, 0.46, sz * 0.21);
      p.box('steel', 0.86, 0.015, 0.46, 0, 0.25, 0, 0);
      p.casters(0.82, 0.42, 0.035);
      p.sheet('drape', 60, 36, (u, v) => { // table cover with hanging folds
        const s = (u - 0.5) * 1.5;
        const t = (v - 0.5) * 1.05;
        const ox = Math.max(0, Math.abs(s) - 0.455);
        const oz = Math.max(0, Math.abs(t) - 0.255);
        const drop = Math.max(ox, oz);
        const out = 0.012 + 0.012 * Math.min(1, drop / 0.2) * Math.min(1, Math.abs(ox - oz) / 0.1) * (Math.sin((ox > oz ? t : s) * 33) + 1) + 0.7 * Math.min(ox, oz);
        const fold = 0.3 * (ox - oz) * Math.min(1, Math.min(ox, oz) / 0.08); // keeps the two halves of a corner fold apart
        return [Math.sign(s) * (Math.min(Math.abs(s), 0.455) + (ox > 0 ? out + fold : 0)), 0.875 - drop, Math.sign(t) * (Math.min(Math.abs(t), 0.255) + (oz > 0 ? out - fold : 0))];
      });
      instruments(p, 0.62, 0.3, 0.878, count - 4);
      p.lathe('steel', [[0, 0.88], [0.05, 0.88], [0.075, 0.93], [0.08, 0.93], [0.055, 0.877], [0, 0.877]], 0.38, 0, 0.1);
      p.lathe('blue', [[0, 0.88], [0.035, 0.88], [0.05, 0.92], [0.053, 0.92], [0.038, 0.877], [0, 0.877]], 0.38, 0, -0.1);
      p.box('paper', 0.09, 0.03, 0.09, -0.38, 0.895, 0.08);
      p.box('drapeLight', 0.13, 0.025, 0.2, -0.37, 0.893, -0.12, 0.01);
    });
  }
  p.item(0.87, -1.09, 0, 0.84, 0.42, () => basinStand(p, 2));
  p.item(-1.15, -0.87, 0.3, 0.42, 0.42, () => basinStand(p, 1));
  p.item(0.95, 0.2, 0, 0.4, 0.4, () => stool(p));
  p.item(0.82, -0.5, 0, 0.5, 0.5, () => ivStand(p, 1));
  // Electrosurgical unit on its cart, with smoke evacuator below.
  p.item(-0.97, -1.44, 0, 0.5, 0.5, () => {
    shelfRack(p, 0.48, 0.48, 0.82, 3);
    unit(p, 0.4, 0.17, 0.38, 0.84, 2);
    unit(p, 0.38, 0.22, 0.38, 0.53, 5);
    for (const [i, m] of ['blue', 'yellow'].entries()) p.box(m, 0.09, 0.05, 0.07, -0.1 + i * 0.2, 0.235, 0.1, 0.015);
    p.tube('darkPlastic', [[0.1, 0.9, 0.2], [0.18, 0.75, 0.34], [0.3, 0.2, 0.5], [0.5, 0.012, 0.8], [0.6, 0.012, 1.1]], 0.006);
  });
  p.item(-1.52, -1.42, 0, 0.45, 0.42, () => { // patient warming unit
    p.box('cream', 0.42, 0.34, 0.36, 0, 0.3, 0, 0.05);
    p.box('blue', 0.36, 0.05, 0.004, 0, 0.4, 0.182, 0);
    p.cyl('steel', 0.012, 0.7, -0.14, 0.8, -0.13);
    p.screen('unit', 0.12, 0.06, 0, 0.3, 0.184, 0);
    p.tube('clearPlastic', [[0.1, 0.35, 0.18], [0.2, 0.3, 0.4], [0.4, 0.07, 0.75], [0.75, 0.06, 1.1], [0.95, 0.25, 1.25]], 0.034);
    p.casters(0.34, 0.28, 0.04);
  });
}

// ---------------------------------------------------------------- anaesthesia, at the head (south)

function anaesthesia(p) {
  // The VA plan puts the machine at the patient's right. The robot stands there in this operation,
  // so the machine and the anaesthesia cart have swapped towards the left.
  p.item(-1.32, 1.95, 1.45, 0.82, 0.66, () => {
    p.box('cream', 0.78, 0.6, 0.56, 0, 0.44, 0, 0.03);
    for (let i = 0; i < 3; i++) { p.box('white', 0.42, 0.15, 0.02, -0.14, 0.24 + i * 0.175, 0.285); p.box('steel', 0.2, 0.012, 0.02, -0.14, 0.28 + i * 0.175, 0.3, 0); }
    p.box('steel', 0.84, 0.03, 0.62, 0, 0.77, 0.02);
    p.box('cream', 0.78, 0.44, 0.24, 0, 1.0, -0.15, 0.02);
    p.box('steel', 0.8, 0.02, 0.32, 0, 1.23, -0.13);
    // Vaporizers and flow tubes.
    for (const [i, m] of ['yellow', 'blue'].entries()) { p.box('cream', 0.1, 0.17, 0.12, 0.08 + i * 0.13, 1.02, 0.03, 0.015); p.cyl(m, 0.042, 0.045, 0.08 + i * 0.13, 1.125, 0.035); }
    for (let i = 0; i < 3; i++) { p.cyl('clearPlastic', 0.011, 0.2, -0.3 + i * 0.045, 1.05, -0.015); p.cyl(['green', 'blue', 'yellow'][i], 0.014, 0.02, -0.3 + i * 0.045, 0.93, -0.005, Q); }
    // Bellows, absorber and breathing hoses to the patient's head.
    p.cyl('clearPlastic', 0.07, 0.2, 0.3, 0.89, 0.16);
    for (let i = 0; i < 7; i++) p.ring('darkPlastic', 0.05, 0.009, 0.3, 0.81 + i * 0.022, 0.16, Q);
    p.cyl('cream', 0.065, 0.19, 0.3, 0.64, 0.33);
    for (const k of [0, 1]) p.cyl('white', 0.014, 0.05, 0.27 + k * 0.07, 0.72, 0.41, Q);
    p.ball('green', 0.06, 0.46, 0.6, 0.36, 1.5);
    // Screens: ventilator and patient monitor.
    p.cyl('steel', 0.016, 0.28, -0.22, 1.36, -0.15);
    p.screen('ventilator', 0.3, 0.2, -0.22, 1.42, -0.1, 0.018, 'darkPlastic');
    p.cyl('steel', 0.016, 0.34, 0.2, 1.4, -0.15);
    p.screen('vitals', 0.42, 0.28, 0.2, 1.52, -0.1, 0.018, 'darkPlastic');
    for (const [i, m] of ['green', 'blue'].entries()) { p.cyl(m, 0.052, 0.6, -0.2 + i * 0.2, 0.52, -0.35); p.ball(m, 0.052, -0.2 + i * 0.2, 0.82, -0.35); p.cyl('steel', 0.014, 0.06, -0.2 + i * 0.2, 0.89, -0.35); }
    p.casters(0.68, 0.5, 0.06);
  });
  p.item(-1.95, 2.55, 2.3, 0.66, 0.5, () => { // anaesthesia cart
    p.box('blue', 0.64, 0.78, 0.48, 0, 0.53, 0, 0.02);
    for (let i = 0; i < 6; i++) { p.box('white', 0.58, 0.108, 0.02, 0, 0.21 + i * 0.122, 0.245); p.box('steel', 0.24, 0.012, 0.02, 0, 0.235 + i * 0.122, 0.26, 0); }
    p.box('cream', 0.68, 0.03, 0.52, 0, 0.94, 0);
    p.box('clearPlastic', 0.6, 0.16, 0.12, 0, 1.04, -0.18, 0.01);
    p.box('red', 0.14, 0.17, 0.12, 0.23, 1.04, 0.08, 0.015);
    p.box('drapeLight', 0.2, 0.02, 0.26, -0.15, 0.965, 0.06);
    p.casters(0.52, 0.36, 0.055);
  });
  p.item(-0.2, 2.12, Math.PI, 0.42, 0.42, () => stool(p, true));
  p.item(-0.78, 1.42, 2.0, 0.5, 0.5, () => ivStand(p, 2));
}

// ---------------------------------------------------------------- surgeon console

function console_(p) {
  // In the VA plan the console stands under the wall monitors, with the surgeon facing west.
  // The outline follows the simple shape in elevation 4-132. It is a generic console, not a copy of a product.
  p.item(-2.62, -3.55, Q, 0.98, 1.0, () => {
    p.box('darkPlastic', 0.92, 0.09, 1.5, 0, 0.13, 0.2, 0.03);
    p.casters(0.8, 1.3, 0.05);
    for (const s of [-1, 1]) p.box('cream', 0.13, 0.62, 0.55, s * 0.37, 0.48, -0.17, 0.04);
    p.box('greyPlastic', 0.6, 0.5, 0.3, 0, 0.45, -0.28, 0.03);
    // Head housing: a rounded shield, widest at the top.
    const shield = [[-0.5, 0.86], [-0.52, 1.1], [-0.46, 1.36], [-0.3, 1.52], [-0.05, 1.57], [0.1, 1.5], [0.2, 1.36], [0.22, 1.2], [0.14, 1.1], [-0.02, 1.03], [-0.12, 0.9], [-0.2, 0.8], [-0.42, 0.78]];
    p.side('white', shield, 0.86, 0, 0.05);
    p.side('greyPlastic', shield.map(([z, y]) => [z * 0.9 - 0.02, (y - 1.17) * 0.86 + 1.17]), 0.9, 0, 0.02);
    // Viewer opening with forehead rest.
    p.box('pad', 0.46, 0.08, 0.07, 0, 1.44, 0.25, 0.03, -0.3);
    p.box('blackGloss', 0.4, 0.2, 0.08, 0, 1.27, 0.26, 0.035);
    for (const s of [-1, 1]) p.cyl('darkPlastic', 0.034, 0.05, s * 0.034, 1.28, 0.31, Q);
    for (const s of [-1, 1]) p.box('accent', 0.008, 0.012, 0.36, s * 0.47, 1.2, -0.13, 0);
    // Arm rest with touch panel, and the two hand controllers on their linkages.
    p.box('pad', 0.78, 0.05, 0.12, 0, 0.8, 0.33, 0.024);
    p.box('cream', 0.8, 0.05, 0.22, 0, 0.77, 0.2, 0.02);
    p.screen('console', 0.17, 0.09, 0, 0.83, 0.2, 0.008);
    for (const s of [-1, 1]) {
      p.tube('steel', [[s * 0.2, 1.08, -0.02], [s * 0.24, 1.0, 0.1], [s * 0.21, 0.94, 0.2], [s * 0.16, 0.95, 0.25]], 0.014);
      p.ball('darkPlastic', 0.024, s * 0.24, 1.0, 0.1, 1);
      p.cyl('darkPlastic', 0.017, 0.09, s * 0.15, 0.95, 0.27, Q);
      for (const k of [-1, 1]) p.box('steel', 0.012, 0.004, 0.06, s * 0.15 + k * 0.016, 0.95, 0.31, 0, 0, k * 0.25);
    }
    // Pedals.
    p.box('darkPlastic', 0.8, 0.05, 0.42, 0, 0.19, 0.66, 0.02);
    for (const [i, m] of ['greyPlastic', 'greyPlastic', 'blue', 'yellow', 'blue'].entries()) p.box(m, 0.11, 0.025, 0.17, -0.29 + i * 0.145, 0.235, 0.68 - (i > 1 ? 0.03 : 0), 0.01, 0.2);
    p.tube('darkPlastic', [[-0.3, 0.3, -0.45], [-0.45, 0.05, -0.55], [-0.75, 0.014, -0.4], [-1.1, 0.014, 0.4], [-1.6, 0.014, 1.0]], 0.013);
  });
  p.solids.push([-1.86, -3.55, 0.22, 0.42, 0]); // pedals
  p.item(-1.42, -3.55, -Q, 0.42, 0.42, () => stool(p, true));
}

// ---------------------------------------------------------------- video cart

function videoCart(p) {
  p.item(0.08, -1.94, 0, 0.72, 0.68, () => {
    for (const x of [-0.31, 0.31]) p.box('cream', 0.03, 1.2, 0.6, x, 0.74, 0, 0.012);
    p.box('cream', 0.64, 1.2, 0.02, 0, 0.74, -0.29);
    const heights = [[0.16, 0.2, 3], [0.41, 0.14, 2], [0.62, 0.13, 5], [0.82, 0.14, 8], [1.03, 0.12, 6]];
    for (const [y, h, seed] of heights) { p.box('steel', 0.6, 0.014, 0.58, 0, y, 0, 0); unit(p, 0.5, h, 0.46, y + 0.01, seed); }
    p.box('cream', 0.7, 0.035, 0.64, 0, 1.35, 0);
    p.box('greyPlastic', 0.72, 0.07, 0.66, 0, 0.13, 0);
    p.cyl('steel', 0.025, 0.2, 0, 1.46, -0.05);
    p.box('darkPlastic', 0.14, 0.14, 0.05, 0, 1.68, -0.02);
    p.screen('camera', 0.62, 0.37, 0, 1.72, 0.05, 0.016);
    p.cyl('steel', 0.013, 0.5, 0.37, 1.05, 0.0, Q);
    p.cyl('green', 0.07, 0.62, -0.42, 0.5, -0.12); // gas cylinder in its holder
    p.ball('green', 0.07, -0.42, 0.81, -0.12);
    p.cyl('steel', 0.016, 0.07, -0.42, 0.9, -0.12);
    p.box('steel', 0.03, 0.03, 0.18, -0.38, 0.62, -0.12);
    p.tube('clearPlastic', [[0.1, 0.9, 0.24], [0.2, 0.7, 0.4], [0.1, 0.4, 0.55], [-0.1, 0.03, 0.9], [-0.25, 0.012, 1.3]], 0.007);
    p.tube('darkPlastic', [[-0.1, 1.1, 0.24], [-0.2, 0.8, 0.45], [-0.3, 0.2, 0.6], [-0.4, 0.012, 1.0], [-0.3, 0.012, 1.4]], 0.006);
    p.casters(0.58, 0.54, 0.06);
  });
}

// ---------------------------------------------------------------- ceiling arms and surgical lights

export const LAMPS = [ // where each lamp head hangs, aimed at the operating field
  { mount: [-1.75, 0.05], head: [-0.78, 2.22, 0.18], radius: 0.36 },
  { mount: [1.75, 0.05], head: [0.52, 2.3, 0.12], radius: 0.28 },
];
export const LAMP_TARGET = [TABLE.x + 0.02, 0.93, 0.76];

function arm(p, m, a, b, r) {
  const d = new Vector3(...b).sub(new Vector3(...a));
  p.at(...a, Math.atan2(d.x, d.z), () => { p.cyl(m, r, d.length(), 0, 0, d.length() / 2, Q); p.ball(m, r * 1.25, 0, 0, 0); p.ball(m, r * 1.25, 0, 0, d.length()); }, -Math.atan2(d.y, Math.hypot(d.x, d.z)));
}

function lampHead(p, [x, y, z], radius) {
  const aim = new Vector3(...LAMP_TARGET).sub(new Vector3(x, y, z)).normalize();
  // Turn so that local -y points along the aim.
  const tilt = Math.acos(-aim.y);
  p.at(x, y, z, Math.atan2(-aim.x, -aim.z) + Math.PI, () => {
    p.at(0, 0, 0, 0, () => {
      p.lathe('white', [[0, 0.075], [radius * 0.5, 0.07], [radius * 0.92, 0.035], [radius, 0], [radius * 0.98, -0.022], [radius * 0.93, -0.026]]);
      p.lathe('greyPlastic', [[radius * 0.93, -0.026], [radius * 0.9, -0.02], [0, -0.02]].reverse());
      const spots = [[0, 1], [radius * 0.36, 6], [radius * 0.7, 12]];
      for (const [r, n] of spots) for (let i = 0; i < n; i++) p.cyl('lampFace', radius * 0.125, 0.006, r * Math.cos((i * 2 * Math.PI) / n), -0.024, r * Math.sin((i * 2 * Math.PI) / n));
      p.cyl('cream', 0.022, 0.16, 0, -0.1, 0);
      p.ring('greyPlastic', radius * 1.06, 0.011, 0, 0.0, 0, Q);
    }, -tilt);
  });
}

function booms(p) {
  for (const { mount: [mx, mz], head, radius } of LAMPS) {
    const side = Math.sign(mx);
    p.cyl('white', 0.13, 0.07, mx, H - 0.035, mz);
    p.cyl('white', 0.045, 0.34, mx, H - 0.2, mz);
    const hub = [mx, H - 0.36, mz];
    p.cyl('white', 0.06, 0.24, ...hub);
    const knee = [head[0] * 0.55 + mx * 0.45, H - 0.3, head[2] - 0.42];
    arm(p, 'white', [mx, H - 0.3, mz], knee, 0.028);
    arm(p, 'white', knee, [head[0], head[1] + 0.26, head[2]], 0.024);
    arm(p, 'white', [head[0], head[1] + 0.26, head[2]], [head[0], head[1] + 0.06, head[2]], 0.018);
    lampHead(p, head, radius);
    // Second, smaller head parked to the side, as in the ceiling plan.
    const spare = [side * 2.35, 2.32, 0.75];
    arm(p, 'white', [mx, H - 0.42, mz], [spare[0], 2.55, spare[2] - 0.2], 0.026);
    arm(p, 'white', [spare[0], 2.55, spare[2] - 0.2], [spare[0], 2.4, spare[2]], 0.018);
    p.at(...spare, 0, () => { p.lathe('white', [[0, 0.06], [0.14, 0.05], [0.2, 0.02], [0.21, -0.01], [0.19, -0.02]]); p.lathe('greyPlastic', [[0, -0.015], [0.19, -0.018]]); });
    // Monitor on its own arm.
    const screen = side < 0 ? [-1.45, 2.05, 1.02, 2.05] : [1.2, 2.05, -0.35, -1.0];
    arm(p, 'white', [mx, H - 0.48, mz], [screen[0], 2.6, screen[2]], 0.026);
    p.cyl('white', 0.018, 0.4, screen[0], 2.42, screen[2]);
    p.at(screen[0], screen[1], screen[2], screen[3], () => { p.box('greyPlastic', 0.1, 0.34, 0.05, 0, 0.12, -0.06); p.screen(side < 0 ? 'vitals' : 'camera', 0.66, 0.39, 0, 0, 0.0, 0.016); p.cyl('steel', 0.01, 0.4, 0, -0.25, 0.02, 0, Q); });
  }
  // Service columns hanging from the ceiling: equipment (north) and anaesthesia (south).
  for (const [mx, mz, cx, cz, turn, gases] of [[-0.53, -1.44, -1.3, -1.95, 0.3, 'equipment'], [0.24, 2.25, -0.75, 2.62, Math.PI, 'anaesthesia'], [2.68, -2.18, 2.6, -1.55, -2.3, 'notes']]) {
    p.cyl('white', 0.19, 0.08, mx, H - 0.04, mz);
    p.cyl('white', 0.09, 0.3, mx, H - 0.2, mz);
    arm(p, 'white', [mx, H - 0.3, mz], [cx, H - 0.34, cz], 0.06);
    p.cyl('white', 0.075, 0.5, cx, H - 0.55, cz);
    p.item(cx, cz, turn, 0.54, 0.5, () => {
      if (gases === 'notes') { // documentation workstation
        p.box('cream', 0.12, 0.9, 0.1, 0, 1.85, 0, 0.02);
        p.screen('notes', 0.5, 0.3, 0, 1.6, 0.1, 0.014);
        p.box('greyPlastic', 0.55, 0.025, 0.3, 0, 1.14, 0.18);
        p.box('darkPlastic', 0.4, 0.015, 0.14, 0, 1.16, 0.2);
        p.box('cream', 0.06, 0.4, 0.05, 0, 1.3, 0.02);
        return;
      }
      p.box('cream', 0.34, 1.05, 0.26, 0, 1.95, 0, 0.03);
      for (let i = 0; i < 4; i++) p.cyl(['green', 'blue', 'yellow', 'white'][i], 0.024, 0.02, -0.105 + i * 0.07, 2.25, 0.135, Q);
      for (let i = 0; i < 6; i++) { p.box('red', 0.06, 0.09, 0.008, -0.09 + (i % 3) * 0.09, 2.08 - Math.floor(i / 3) * 0.12, 0.134, 0); p.box('darkPlastic', 0.024, 0.05, 0.01, -0.09 + (i % 3) * 0.09, 2.08 - Math.floor(i / 3) * 0.12, 0.135, 0); }
      for (const y of [1.44, 1.72]) { p.box('steel', 0.52, 0.018, 0.4, 0, y, 0.14); for (const x of [-0.26, 0.26]) p.box('steel', 0.01, 0.03, 0.4, x, y - 0.015, 0.14, 0); }
      unit(p, 0.38, 0.12, 0.3, 1.45, 3, 0.13);
      if (gases === 'equipment') unit(p, 0.36, 0.13, 0.3, 1.73, 2, 0.13);
      p.tube(gases === 'equipment' ? 'darkPlastic' : 'green', [[-0.1, 2.25, 0.15], [-0.22, 2.0, 0.3], [-0.3, 1.5, 0.28], [-0.24, 1.3, 0.2]], 0.007);
    });
  }
}

/** The published cart model is only the column, so it gets a plain base to stand on. This base is our own design. */
function cartBase(p) {
  const turn = Math.atan2(CART.x - TABLE.x, CART.z - 0.72);
  p.solids.push([CART.x, CART.z, 0.3, 0.36, +turn.toFixed(3)]);
  p.at(CART.x, 0, CART.z, turn, () => {
    // Chassis: a dark skirt with a rubber bumper, and a grey shell above it.
    p.box('greyPlastic', 0.56, 0.06, 0.66, 0, 0.085, 0.06, 0.02);
    p.box('rubber', 0.584, 0.028, 0.684, 0, 0.118, 0.06, 0.012);
    p.box('robotSlate', 0.56, 0.1, 0.66, 0, 0.18, 0.06, 0.04);
    p.box('robotCover', 0.42, 0.03, 0.36, 0, 0.238, -0.04, 0.012);
    p.casters(0.46, 0.54, 0.05);
    for (const x of [-0.2, 0.2]) { // front feet that hold the cart still
      p.cyl('steel', 0.012, 0.09, x, 0.05, -0.235);
      p.cyl('rubber', 0.03, 0.014, x, 0.008, -0.235);
    }
    // Collar where the column enters the base.
    p.box('greyPlastic', 0.31, 0.05, 0.31, 0, 0.27, 0, 0.012);
    // Drive unit at the back.
    p.box('robotCover', 0.42, 0.5, 0.17, 0, 0.47, 0.25, 0.045);
    p.box('robotSlate', 0.34, 0.3, 0.012, 0, 0.42, 0.336, 0.004);
    for (let i = 0; i < 8; i++) p.box('rubber', 0.24, 0.006, 0.004, 0, 0.33 + i * 0.018, 0.343);
    for (const [x, y] of [[-0.155, 0.285], [0.155, 0.285], [-0.155, 0.555], [0.155, 0.555]]) p.cyl('steel', 0.006, 0.004, x, y, 0.343, Q);
    // Control panel on its slanted top, with the steering bar.
    p.at(0, 0.735, 0.27, 0, () => {
      p.box('greyPlastic', 0.34, 0.02, 0.13, 0, 0, 0, 0.008);
      p.box('blackGloss', 0.15, 0.004, 0.08, -0.06, 0.011, 0);
      for (let i = 0; i < 4; i++) p.cyl('indicator', 0.004, 0.004, 0.045 + i * 0.016, 0.012, -0.03);
      p.cyl('yellow', 0.024, 0.005, 0.1, 0.012, 0.02);
      p.cyl('red', 0.016, 0.022, 0.1, 0.022, 0.02);
    }, 0.45);
    for (const x of [-0.19, 0.19]) p.tube('steel', [[x, 0.62, 0.31], [x, 0.82, 0.36], [x, 0.93, 0.4]], 0.011);
    p.cyl('steel', 0.011, 0.44, 0, 0.93, 0.4, 0, Q);
    for (const x of [-0.13, 0.13]) p.cyl('rubber', 0.0165, 0.13, x, 0.93, 0.4, 0, Q);
    // Brake pedals and the cable outlet.
    for (const [x, m] of [[-0.09, 'red'], [0.02, 'green']]) p.box(m, 0.08, 0.014, 0.07, x, 0.075, 0.42, 0.005, -0.25);
    p.cyl('rubber', 0.026, 0.05, 0.19, 0.15, 0.4, Q);
  });
  p.tube('darkPlastic', [[CART.x + 0.19 * Math.cos(turn) + 0.42 * Math.sin(turn), 0.15, CART.z - 0.19 * Math.sin(turn) + 0.42 * Math.cos(turn)], [1.1, 0.014, 2.0], [1.7, 0.014, 2.3], [2.2, 0.014, 3.2], [2.1, 0.014, 4.2]], 0.014);
}

