// What the chip task looks like: the board on its fixture, the mat, the chips and the other parts. Board and mat are our own design.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, Quaternion, Shape, SRGBColorSpace, Vector3,
} from 'three';
import { BOARD, FINGER, KINDS, LEAD, MAT, opening, PARTS, pins, PITCH, PLACES } from './chip-task.js';
import { block, material, solid } from './lab-scene.js';

const DOTS = 24000; // of the drawings, for each metre
const DEGREE = Math.PI / 180;

/** A flat drawing, wide along z and deep along x as the learner sees it. paint gets a pen that counts in metres from the middle: right, and nearer. */
function drawing(deep, wide, paint) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(wide * DOTS), Math.round(deep * DOTS)];
  const pen = canvas.getContext('2d');
  pen.setTransform(DOTS, 0, 0, DOTS, canvas.width / 2, canvas.height / 2);
  paint(pen);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
/** Runs paint with the pen at a part's place and turn: x along the chip, y across it. */
function at(pen, o, { x, z, turn = 0 }, paint) {
  pen.save();
  pen.translate(-(z - o.z), x - o.x);
  pen.rotate((-90 - turn) * DEGREE); // the part's x runs along the room's x when turn is 0, which is down on the drawing
  pen.scale(-1, 1);
  paint();
  pen.restore();
}

function paintBoard(pen) {
  pen.fillStyle = '#0f3f33';
  pen.fillRect(-0.05, -0.04, 0.1, 0.08);
  // Traces: only to look at. They lead nowhere.
  pen.strokeStyle = '#1b5a48';
  pen.lineCap = pen.lineJoin = 'round';
  pen.lineWidth = 0.00025;
  for (const p of PLACES) at(pen, BOARD, p, () => {
    for (const { x, z, row } of pins(KINDS[p.kind])) {
      const far = z + row * (0.004 + 0.0007 * Math.abs(Math.round(x / PITCH)));
      pen.beginPath();
      pen.moveTo(x, z);
      pen.lineTo(x, far);
      pen.lineTo(x + Math.sign(x || 1) * 0.0035, far + row * 0.0035);
      pen.stroke();
    }
  });
  pen.strokeStyle = '#17513f';
  for (let i = 0; i < 9; i++) {
    pen.beginPath();
    pen.moveTo(-0.034 + i * 0.0011, 0.037);
    pen.lineTo(-0.034 + i * 0.0011, 0.03 - i * 0.0011);
    pen.lineTo(0.02 - i * 0.0011, 0.03 - i * 0.0011);
    pen.stroke();
  }
  pen.fillStyle = '#b48a3c';
  for (let i = 0; i < 70; i++) { // holes from one side of the board to the other
    const [x, y] = [((i * 61) % 97) / 97 * 0.09 - 0.045, ((i * 37) % 71) / 71 * 0.07 - 0.035];
    if (PLACES.some((p) => Math.hypot(x + p.z - BOARD.z, y - p.x + BOARD.x) < 0.012)) continue;
    pen.beginPath();
    pen.arc(x, y, 0.0003, 0, 7);
    pen.fill();
  }
  // White print: the outline of each chip, a dot at pin 1, and its name.
  pen.strokeStyle = pen.fillStyle = '#e6ebe6';
  pen.lineWidth = 0.00018;
  for (const p of PLACES) {
    const kind = KINDS[p.kind];
    at(pen, BOARD, p, () => {
      const [l, w] = [kind.long / 2 + 0.0004, (kind.rows - kind.pad[0]) / 2 - 0.0004];
      pen.strokeRect(-l, -w, 2 * l, 2 * w);
      pen.beginPath();
      pen.arc(pins(kind)[0].x - 0.0013, pins(kind)[0].z, 0.00035, 0, 7);
      pen.fill();
    });
  }
  const text = (word, x, z, size = 0.0024) => {
    pen.save();
    pen.translate(-(z - BOARD.z), x - BOARD.x);
    pen.scale(1 / DOTS, 1 / DOTS); // a font cannot be smaller than a dot
    pen.font = `600 ${size * DOTS}px "Instrument Sans Variable", sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(word, 0, 0);
    pen.restore();
  };
  text('U1', 0.35, -0.0415);
  text('U2', 0.317, -0.0425);
  text('U3', 0.3365, -0.09);
  text('PreciNeer practice board', 0.3655, -0.09, 0.0022);
}

function paintMat(pen) {
  pen.fillStyle = '#23465c';
  pen.fillRect(-0.06, -0.05, 0.12, 0.1);
  pen.strokeStyle = '#2f5a73';
  pen.lineWidth = 0.0002;
  for (let v = -0.06; v <= 0.0601; v += 0.01) {
    pen.beginPath();
    pen.moveTo(v, -0.05); pen.lineTo(v, 0.05);
    pen.moveTo(-0.06, v); pen.lineTo(0.06, v);
    pen.stroke();
  }
}

/** One chip: its middle line underneath is at 0, 0, 0. */
function buildChip(id, kind, looks) {
  const root = new Group();
  const { long, wide, span, high, foot, pins: count } = kind;
  const [low, mid] = [0.0002, high * 0.5];
  // The body: two halves that slope a little, as a mould leaves them.
  const slope = 0.00022;
  const half = (y0, y1, a, b) => {
    const g = new BoxGeometry(long, y1 - y0, wide);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const inset = p.getY(i) > 0 ? b : a;
      p.setXYZ(i, p.getX(i) - Math.sign(p.getX(i)) * inset, p.getY(i), p.getZ(i) - Math.sign(p.getZ(i)) * inset);
    }
    g.computeVertexNormals();
    return solid(g, looks.body, 0, (y0 + y1) / 2, 0);
  };
  root.add(half(low, mid, slope, 0), half(mid, high, 0, slope));
  // The pins: out of the side, down, and flat at the end.
  const [reach, out, t] = [span / 2, wide / 2, 0.0002];
  const knee = out + Math.max(0.0003, (reach - foot - out) * 0.55);
  const line = [[out - 0.0002, mid + t / 2], [knee, mid + t / 2], [reach - foot + 0.0001, t], [reach, t], [reach, 0], [reach - foot, 0], [knee - 0.00015, mid - t / 2], [out - 0.0002, mid - t / 2]];
  const shape = new Shape();
  line.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const pin = new ExtrudeGeometry(shape, { depth: LEAD, bevelEnabled: false }).translate(0, 0, -LEAD / 2).rotateY(-Math.PI / 2); // out along +z
  const all = new InstancedMesh(pin, looks.tin, count);
  pins(kind, false).forEach(({ x, row }, i) => all.setMatrixAt(i, new Matrix4().makeRotationY(row > 0 ? 0 : Math.PI).setPosition(x, 0, 0)));
  all.castShadow = all.receiveShadow = true;
  root.add(all);
  // The top: its number on the board, and a dot at pin 1.
  const map = drawing(wide - 0.0005, long - 0.0005, (pen) => {
    pen.fillStyle = '#1b1d1f';
    pen.fillRect(-1, -1, 2, 2);
    pen.fillStyle = '#c9cdca';
    pen.beginPath();
    pen.arc(-long / 2 + 0.00095, wide / 2 - 0.00095, 0.00035, 0, 7);
    pen.fill();
    pen.scale(1 / DOTS, 1 / DOTS);
    pen.font = `600 ${0.0018 * DOTS}px "Instrument Sans Variable", sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(id, 0, 0);
  });
  const top = new Mesh(new PlaneGeometry(long - 0.0005, wide - 0.0005).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, roughness: 0.62 }));
  top.position.y = high + 0.00001;
  top.receiveShadow = true;
  root.add(top);
  return root;
}

export class ChipView {
  root = new Group();

  constructor(task) {
    this.task = task;
    const looks = {
      body: material('darkPlastic', '#1b1d1f', 0.6),
      tin: material('metal', '#d3d6d6', 0.28, 1),
      gold: material('metal', '#e0b566', 0.3, 1),
      steel: material('steel', '#a9b0b4', 0.35, 0.9),
      black: material('darkPlastic', '#15181a', 0.5),
      edge: material('board', '#1f5747', 0.6),
    };
    const add = (...args) => { const m = solid(...args); this.root.add(m); return m; };
    const flat = (o, map, roughness, y) => {
      const m = add(new PlaneGeometry(o.wide, o.deep).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), new MeshStandardMaterial({ map, roughness }), o.x, y, o.z);
      m.castShadow = false;
    };
    // The board, held on a fixture by four screws.
    const { x, z, deep, wide, base, top } = BOARD;
    add(block(deep - 0.006, base, wide - 0.006, 0.0012), looks.black, x, base / 2, z);
    add(new BoxGeometry(deep, top - base, wide), looks.edge, x, (top + base) / 2, z);
    flat(BOARD, drawing(deep, wide, paintBoard), 0.42, top + 0.00001);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      add(new CylinderGeometry(0.0021, 0.0023, 0.0006, 28), looks.steel, x + a * (deep / 2 - 0.0035), top + 0.0003, z + b * (wide / 2 - 0.0035));
      add(new CylinderGeometry(0.0011, 0.0011, 0.0002, 6), looks.black, x + a * (deep / 2 - 0.0035), top + 0.0006, z + b * (wide / 2 - 0.0035));
    }
    const pads = PLACES.flatMap((p) => {
      const place = new Matrix4().compose(new Vector3(p.x, top + 0.00003, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.turn * DEGREE), new Vector3(1, 1, 1));
      const [across, along] = KINDS[p.kind].pad;
      return pins(KINDS[p.kind]).map((pin) => place.clone().multiply(new Matrix4().makeScale(along, 0.00004, across).setPosition(pin.x, 0, pin.z)));
    });
    const copper = new InstancedMesh(new BoxGeometry(1, 1, 1), looks.gold, pads.length);
    pads.forEach((m, i) => copper.setMatrixAt(i, m));
    copper.receiveShadow = true;
    this.root.add(copper);
    // Parts that are already there.
    for (const p of PARTS) {
      const y = top + p.high / 2;
      if (p.kind === 'socket') {
        add(block(p.dx, p.high, p.dz, 0.0006), looks.black, p.x, y, p.z);
        for (let i = 0; i < 12; i++) for (const r of [-1, 1]) add(new BoxGeometry(0.0009, 0.0003, 0.0009), looks.gold, p.x + (i - 5.5) * 0.00254, top + p.high, p.z + r * 0.00127);
      } else if (p.kind === 'can') {
        add(block(p.dx, 0.0016, p.dz, 0.0005), looks.black, p.x, top + 0.0008, p.z);
        add(new CylinderGeometry(0.0031, 0.0031, p.high - 0.0016, 36), looks.steel, p.x, top + 0.0008 + p.high / 2, p.z);
      } else {
        add(new BoxGeometry(p.dx * 0.72, p.high, p.dz), p.kind === 'resistor' ? looks.black : material('ceramic', '#a58a68', 0.5), p.x, y, p.z);
        for (const s of [-1, 1]) add(new BoxGeometry(p.dx * 0.16, p.high * 1.04, p.dz * 1.02), looks.tin, p.x + s * p.dx * 0.42, y, p.z);
      }
    }
    // The mat.
    add(block(MAT.deep, MAT.top, MAT.wide, 0.0009), material('mat', '#23465c', 0.85), MAT.x, MAT.top / 2, MAT.z);
    flat({ ...MAT, deep: MAT.deep - 0.004, wide: MAT.wide - 0.004 }, drawing(MAT.deep, MAT.wide, paintMat), 0.85, MAT.top + 0.00002);

    this.chips = task.chips.map(({ id }) => { const m = buildChip(id, KINDS[PLACES.find((p) => p.id === id).kind], looks); this.root.add(m); return m; });
    // The fingertips as lines, for the small picture, where the robot is left out.
    this.fingers = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: '#5fe3ee', depthTest: false, transparent: true }));
    this.fingers.renderOrder = 9;
    this.fingers.visible = false;
    this.fingers.frustumCulled = false;
    this.root.add(this.fingers);
  }

  update() {
    this.task.chips.forEach((c, i) => {
      this.chips[i].position.copy(c.position);
      if (c.position.y - BOARD.top < 1e-5 && c.position.y >= BOARD.top - 1e-5) this.chips[i].position.y += 0.00005; // on the copper
      this.chips[i].quaternion.copy(c.quaternion);
    });
  }

  /** place, turn: the tool. */
  drawFingers(place, turn) {
    const { half } = opening(this.task.turn);
    const w = FINGER.wide / 2;
    const lines = [];
    for (const s of [-1, 1]) {
      const c = [[half, -w], [half, w], [half + FINGER.thick, w], [half + FINGER.thick, -w]].map(([x, y]) => new Vector3(s * x, y, 0).applyQuaternion(turn).add(place).toArray());
      c.forEach((p, i) => lines.push(...p, ...c[(i + 1) % 4]));
    }
    this.fingers.geometry.setAttribute('position', new Float32BufferAttribute(lines, 3));
  }
}
