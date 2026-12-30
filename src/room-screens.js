import { CanvasTexture, SRGBColorSpace } from 'three';

// What the screens in the room show. All values are made up for the scene, and the patient monitor says so.
const BG = '#06141b';
const LINE = '#35b7d8';
const PALE = '#cfe6ee';
export const logo = new Image();
logo.src = './brand/surgineer/lockup-dark.svg';
const font = (px, weight = 400) => `${weight} ${px}px "Instrument Sans Variable", system-ui, sans-serif`;

function text(c, words, x, y, px, color = PALE, weight = 400, align = 'left') {
  c.font = font(px, weight);
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(words, x, y);
}

const beat = (t) => { // one heartbeat, t from 0 to 1
  const peak = (at, width, height) => height * Math.exp(-(((t - at) / width) ** 2));
  return peak(0.18, 0.025, 0.14) - peak(0.27, 0.009, 0.14) + peak(0.3, 0.011, 1) - peak(0.33, 0.01, 0.24) + peak(0.55, 0.045, 0.24);
};
const pulse = (t) => Math.exp(-(((t - 0.3) / 0.12) ** 2)) + 0.4 * Math.exp(-(((t - 0.58) / 0.1) ** 2));
const breath = (t) => (t < 0.45 ? 1 / (1 + Math.exp(-(t - 0.08) * 60)) : 1 / (1 + Math.exp((t - 0.5) * 60)));

function wave(c, x, y, w, h, color, shape, seconds, now) {
  c.strokeStyle = color;
  c.lineWidth = 2.5;
  c.beginPath();
  const span = 5; // seconds across the screen
  const head = (now / span) % 1;
  for (let i = 0; i <= w; i += 2) {
    const share = i / w;
    const age = (head - share + 1) % 1;
    if (age > 0.97) { c.moveTo(x + i, y); continue; } // the gap in front of the sweep
    const v = shape((((now - age * span) / seconds) % 1 + 1) % 1);
    if (i === 0) c.moveTo(x, y - v * h); else c.lineTo(x + i, y - v * h);
  }
  c.stroke();
}

const draw = {
  vitals(c, w, h, now) {
    const rows = [
      ['HR', '72', '#5fe08c', beat, 60 / 72], ['SpO2 %', '98', '#5ad1f0', pulse, 60 / 72], ['etCO2 mmHg', '36', '#f0d264', breath, 5],
    ];
    rows.forEach(([label, value, color, shape, seconds], i) => {
      const y = h * (0.17 + i * 0.25);
      wave(c, 12, y + h * 0.08, w * 0.66, h * 0.16, color, shape, seconds, now);
      text(c, label, w * 0.71, y - h * 0.08, 14, color);
      text(c, value, w * 0.97, y + h * 0.04, 46, color, 600, 'right');
    });
    text(c, 'NIBP 118 / 74', 14, h * 0.86, 24, '#f0a0a0', 600);
    text(c, 'Simulated patient', w - 12, h * 0.87, 16, '#8fb0bc', 400, 'right');
  },
  ventilator(c, w, h, now) {
    wave(c, 12, h * 0.36, w * 0.68, h * 0.2, '#f0d264', breath, 5, now);
    wave(c, 12, h * 0.74, w * 0.68, h * 0.2, '#5fe08c', pulse, 5, now);
    [['Rate', '12'], ['Tidal mL', '480'], ['PEEP', '5']].forEach(([a, b], i) => {
      text(c, a, w * 0.74, h * (0.14 + i * 0.3), 15, '#8fb0bc');
      text(c, b, w * 0.97, h * (0.24 + i * 0.3), 32, PALE, 600, 'right');
    });
  },
  plan(c, w, h) {
    if (logo.naturalWidth) c.drawImage(logo, w - 201, 24, 171, 40);
    text(c, 'Case 001', 30, 44, 34, PALE, 600);
    text(c, 'Robot-assisted laparoscopic cholecystectomy', 30, 84, 21, LINE);
    ['Access', 'Exposure', 'Critical view of safety'].forEach((phase, i) => {
      const y = 128 + i * 42;
      c.strokeStyle = LINE;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(46, y, 15, 0, 7);
      c.stroke();
      text(c, String(i + 1), 46, y + 1, 18, PALE, 600, 'center');
      text(c, phase, 78, y, 24);
    });
    text(c, 'Training simulation. Not reviewed by a surgeon.', 30, h - 20, 15, '#8fb0bc');
  },
  camera(c, w, h) { text(c, 'Camera', w / 2, h / 2, 30, LINE, 400, 'center'); },
  clock(c, w) {
    const r = w / 2;
    c.clearRect(0, 0, w, w); // a round face
    c.fillStyle = '#eef1f0';
    c.beginPath();
    c.arc(r, r, r, 0, 7);
    c.fill();
    const now = new Date();
    const hand = (turn, length, width, color) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(r, r);
      c.lineTo(r + Math.sin(turn * 2 * Math.PI) * length * r, r - Math.cos(turn * 2 * Math.PI) * length * r);
      c.stroke();
    };
    for (let i = 1; i <= 12; i++) text(c, String(i), r + Math.sin((i * Math.PI) / 6) * r * 0.78, r - Math.cos((i * Math.PI) / 6) * r * 0.78, r * 0.2, '#1b2226', 600, 'center');
    const minutes = now.getMinutes() + now.getSeconds() / 60;
    hand((now.getHours() % 12) / 12 + minutes / 720, 0.45, r * 0.06, '#1b2226');
    hand(minutes / 60, 0.68, r * 0.04, '#1b2226');
    hand(now.getSeconds() / 60, 0.72, r * 0.015, '#b3261e');
  },
  timer(c, w, h, now) {
    const s = Math.floor(now);
    const two = (n) => String(n).padStart(2, '0');
    text(c, `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`, w / 2, h / 2, h * 0.62, '#ff6a52', 600, 'center');
  },
  board(c, w, h) {
    c.fillStyle = '#e9edee';
    c.fillRect(0, 0, w, h);
    text(c, 'Operating room', 26, 40, 32, '#23507c', 600);
    [['Case', 'Simulated, for teaching'], ['Procedure', 'Cholecystectomy'], ['Approach', 'Robot-assisted'], ['Position', 'Head up, right side up'], ['Count', 'Not started']].forEach(([a, b], i) => {
      text(c, a, 26, 100 + i * 44, 22, '#5a6a72');
      text(c, b, 170, 100 + i * 44, 24, '#1d2a33');
    });
  },
  notes(c, w, h) {
    text(c, 'Documentation', 20, 28, 22, PALE, 600);
    for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#0d2a36' : '#0a222d'; c.fillRect(20, 54 + i * 34, w - 40, 28); }
  },
  console(c, w, h) { text(c, 'Ready', w / 2, h / 2, 40, '#5fe08c', 600, 'center'); },
  drugs(c, w, h) { text(c, 'Locked', w / 2, h / 2, 34, PALE, 600, 'center'); },
  defib(c, w, h, now) { wave(c, 8, h * 0.62, w - 16, h * 0.4, '#5fe08c', beat, 60 / 72, now); },
  suction(c, w, h) { text(c, 'Standby', w / 2, h / 2, 34, PALE, 400, 'center'); },
  pump(c, w, h) { text(c, '75 mL/h', w / 2, h / 2, 40, '#5fe08c', 600, 'center'); },
  unit(c, w, h) { text(c, 'On', w / 2, h / 2, 44, LINE, 600, 'center'); },
};
export const LIVE = ['vitals', 'ventilator', 'defib', 'timer', 'clock'];

/** Draws a screen's picture. now is the time in seconds. */
export function drawScreen(screen, now) {
  if (!screen.canvas) {
    const p = screen.mesh.geometry.attributes.position;
    const edge = (a, b) => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b));
    const aspect = edge(0, 1) / edge(0, 2);
    const height = ['clock', 'timer', 'pump', 'unit', 'suction', 'console', 'drugs', 'defib'].includes(screen.name) ? 128 : 288;
    screen.canvas = Object.assign(document.createElement('canvas'), { width: Math.round(height * aspect), height });
    screen.texture = new CanvasTexture(screen.canvas);
    screen.texture.colorSpace = SRGBColorSpace;
    screen.texture.anisotropy = 8;
    screen.mesh.material.map = screen.texture;
    if (screen.name === 'clock') screen.mesh.material.alphaTest = 0.5;
  }
  const { width, height } = screen.canvas;
  const c = screen.canvas.getContext('2d');
  c.fillStyle = BG;
  c.fillRect(0, 0, width, height);
  draw[screen.name]?.(c, width, height, now);
  screen.texture.needsUpdate = true;
}
