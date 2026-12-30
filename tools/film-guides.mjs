// Films the demo of each level: a script plays the real page with its real keys and buttons, and every picture is kept.
// Needs the dev server, and playwright-core and Edge, which are not part of this project:
//   run in a folder with playwright-core: node <repo>/tools/film-guides.mjs <out folder> <ffmpeg.exe> wire|chips|gears|surgery [quick]
// quick: only one picture a second, to look at the play. The page's clock is stopped between two pictures, so a slow computer films just as smoothly.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(path.join(process.cwd(), 'x.js'))('playwright-core');
const [out, ffmpeg, level, quick] = process.argv.slice(2);
const TICK = 16; // ms, one frame of the page. Two of them are one picture of the film
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('dialog', (d) => d.accept());
await page.routeWebSocket(/.*/, () => {}); // the dev server cannot reload the page when a file is edited
await page.addInitScript(() => { navigator.getGamepads = () => []; }); // a controller on this computer does not play along
await page.clock.install();
await page.goto(`http://localhost:5173/${level === 'surgery' ? 'theatre' : level}.html`);
await page.locator('#enter').waitFor({ state: 'visible', timeout: 120000 });
await page.waitForTimeout(2500);
await page.clock.pauseAt(await page.evaluate(() => Date.now() + 500));

const film = quick ? null : spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, `${level}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
let pictures = 0;
let hidden = false; // what is not filmed: a jump in the play
async function picture(rate) {
  await page.clock.runFor(2 * TICK * rate);
  if (hidden) return;
  if (!quick || pictures % 30 === 0) {
    const jpeg = await page.screenshot({ type: 'jpeg', quality: quick ? 60 : 93, scale: quick ? 'css' : 'device' });
    if (quick) writeFileSync(path.join(out, `${level}_${String(pictures / 30).padStart(3, '0')}.jpg`), jpeg);
    else if (!film.stdin.write(jpeg)) await new Promise((done) => { film.stdin.once('drain', done); });
  }
  pictures += 1;
}
const badge = (rate) => page.evaluate((r) => { document.querySelector('#film-rate').textContent = r > 1 ? `${r}x speed` : ''; }, rate);
/** Films this many seconds of the film. */
async function roll(seconds, rate = 1) { await badge(rate); for (let i = 0; i < seconds * 30; i++) await picture(rate); }
/** Films while a pilot in the page works. */
async function play(name, args = [], rate = 1, most = 90) {
  await badge(rate);
  await page.evaluate(([n, a]) => { window.busy = true; window.pilots[n](...a).then((v) => { window.gave = v; }, (e) => { window.gave = `ERROR ${e.stack}`; }).finally(() => { window.busy = false; }); }, [name, args]);
  let i = 0;
  while (await page.evaluate(() => window.busy)) {
    await picture(rate);
    if (++i > most * 30) throw new Error(`${name} did not end: ${await page.evaluate(() => document.querySelector('.answer:not([hidden])')?.textContent)}`);
  }
  const gave = await page.evaluate(() => window.gave);
  if (String(gave).startsWith('ERROR')) throw new Error(`${name}: ${gave.slice(0, 300)} ${await page.evaluate(() => window.inTheWay ? window.inTheWay() : '')}`);
  if (gave !== undefined && gave !== 'until') console.log(name, JSON.stringify(args), gave);
}
const tell = (text) => page.evaluate((t) => { document.querySelector('#film-text').textContent = t; document.querySelector('#film').style.opacity = t ? 1 : 0; }, text);
/** Presses a button of the page, with a ring around it. */
async function press(selector, text) {
  const button = text ? page.locator(selector, { hasText: text }).first() : page.locator(selector);
  await button.evaluate((b) => { b.scrollIntoView({ block: 'nearest' }); b.style.outline = '3px solid #ffc46b'; b.style.outlineOffset = '2px'; });
  await roll(0.6);
  await button.evaluate((b) => b.click());
  await roll(0.3);
  await button.evaluate((b) => { b.style.outline = b.style.outlineOffset = ''; }).catch(() => {});
}
const check = async (what) => {
  const says = await page.evaluate(() => [...document.querySelectorAll('.answer, #count, #wrong, #wrong-2, #wrong-3')].filter((e) => e.offsetParent && e.textContent).map((e) => e.textContent).join(' | '));
  console.log(what.padEnd(12), '|', says);
  if (/[1-9]\d* mistake/.test(says) && what !== 'at') throw new Error(`a mistake at ${what}`);
};

await page.addStyleTag({ content: `
  #film, #film-hand { pointer-events: none; }
  #film { position: fixed; z-index: 50; left: 354px; top: 20px; max-width: 540px; padding: 12px 18px; border-radius: 14px; background: #11131ce0; color: #eef0f6; font: 500 19px/1.4 'Instrument Sans Variable', sans-serif; opacity: 0; }
  #film kbd { font-size: 17px; background: #eef0f6; color: #11131c; padding: 3px 9px; margin-right: 5px; } #film-keys:not(:empty) { margin-top: 9px; } #film-rate:not(:empty) { margin-left: 10px; color: #a5e3ea; font-size: 15px; white-space: nowrap; }
  #film-hand { position: fixed; z-index: 60; width: 22px; height: 22px; margin: -11px; border: 3px solid #ffc46b; border-radius: 50%; display: none; } #film-hand.down { background: #ffc46b90; }
  *, *::before, *::after { transition: none !important; }` });
await page.evaluate(() => {
  document.body.insertAdjacentHTML('beforeend', '<div id="film"><span id="film-text"></span><span id="film-rate"></span><div id="film-keys"></div></div><div id="film-hand"></div>');
  window.F = () => new Promise((done) => { requestAnimationFrame(done); });
  window.pilots = { async wait(s) { for (let t = 0; t < s; t += 0.016) await F(); } };
  let shown = '';
  window.showKeys = (keys) => {
    const now = [...keys].map((k) => (k === 'shift' ? 'Shift' : k === ' ' ? 'Space' : k.toUpperCase())).sort().join();
    if (now === shown) return;
    shown = now;
    document.querySelector('#film-keys').replaceChildren(...now.split(',').filter(Boolean).map((k) => Object.assign(document.createElement('kbd'), { textContent: k })));
  };
});

const LEVELS = { wire, chips, gears, surgery };
try { await LEVELS[level](); } catch (e) { console.log('STOPPED', e.message); await check('at'); await page.screenshot({ path: path.join(out, `${level}-stopped.jpg`), type: 'jpeg' }); }
console.log(level, `${(pictures / 30).toFixed(1)} s`);
if (film) { film.stdin.end(); await new Promise((done) => { film.on('close', done); }); }
await browser.close();

// ---------------------------------------------------------------- the lab levels

/** Pilots that hold the same keys as a person, and see where the tool is. */
async function labPilots() {
  await page.evaluate(() => {
    const L = window.lab;
    const [HALT, TURN] = [0.09, 1]; // seconds an arm needs to stop
    const V = L.start?.place.constructor ?? L.arms.left.start.place.constructor;
    const Q = L.start?.turn.constructor ?? L.arms.left.start.turn.constructor;
    const mine = new Set();
    window.keys = (want) => {
      for (const k of mine) if (!want.has(k)) { L.held.delete(k); mine.delete(k); }
      for (const k of want) { L.held.add(k); mine.add(k); }
      showKeys(want);
    };
    window.tap = async (k) => { keys(new Set([k])); for (let i = 0; i < 12; i++) await F(); keys(new Set()); for (let i = 0; i < 6; i++) await F(); };
    window.tool = () => (L.arms ? L.arms[L.task.active] : L).tool;
    window.where = () => tool().getWorldPosition(new V());
    window.facing = () => { const x = new V(1, 0, 0).applyQuaternion(tool().getWorldQuaternion(new Q())); return Math.atan2(-x.z, x.x); };
    window.fold = (a, whole) => a - whole * Math.round(a / whole);
    const near = new V(), right = new V(), up = new V(0, 1, 0);
    /** goal(): { place, turn } wanted now, turn as an angle still to go. Ends when it is there within tol metres, or when until() is true. */
    window.steer = async (goal, { tol = 0.0004, slow = 0.004, until, most = 60, extra = [] } = {}) => {
      let calm = 0;
      for (let t = 0; t < most; t += 0.016) {
        const g = goal();
        L.camera.getWorldDirection(near).negate().setY(0).normalize();
        right.crossVectors(up, near);
        const e = g.place.clone().sub(where());
        const far = Math.max(e.length(), Math.abs(g.turn ?? 0) * 0.02);
        const want = new Set(extra);
        const gentle = g.gentle || far < slow;
        for (const [name, gap, speed, least] of [['yaw', e.dot(right), L.speeds.move, tol], ['pitch', e.y, L.speeds.move, tol], ['insertion', -e.dot(near), L.speeds.move, tol], ['wrist_yaw', -(g.turn ?? 0), L.speeds.turn, 0.012]]) {
          if (!(name in L.steer_)) continue;
          const left = gap - L.speed[name] * speed * HALT;
          if (Math.abs(left) > least * 0.7) want.add(L.KEYS[name][left > 0 ? 1 : 0]);
        }
        if (gentle && want.size) want.add('shift');
        keys(want);
        await F();
        if (until?.()) { keys(new Set()); return 'until'; }
        calm = far < Math.max(tol, 1e-9) * 1.8 && Object.values(L.speed).every((s) => Math.abs(s) < 0.03) ? calm + 1 : 0;
        if (calm > 3) { keys(new Set()); return undefined; }
      }
      keys(new Set());
      throw new Error(`steer: still ${goal().place.clone().sub(where()).toArray().map((v) => (1000 * v).toFixed(2))} mm away, turn ${goal().turn}`);
    };
    window.hand = async (key, until, slow = false) => { for (let i = 0; i < 400 && !until(); i++) { keys(new Set(slow ? [key, 'shift'] : [key])); await F(); } keys(new Set()); for (let i = 0; i < 8; i++) await F(); if (!until()) throw new Error(`hand ${key}`); };
    window.V3 = V;
  });
  await page.evaluate(async () => { // steer is the name of a function of the page here, so the labels are read from the panel's keys
    window.lab.KEYS = (await import('/src/robot-input.js')).KEYS;
    window.lab.steer_ = Object.fromEntries(['yaw', 'pitch', 'insertion', 'wrist_yaw'].map((k) => [k, 1]));
  });
}

async function begin(title) {
  await tell(title);
  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '30%', top: 'auto', bottom: '84px' }); });
  await roll(2);
  await press('#enter');
  await roll(0.6);
  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '', top: '', bottom: '' }); });
}

async function wire() {
  await labPilots();
  await begin('Wire tracing. This demo is played by a script, with the same keys that you use.');
  await tell('The small picture looks along the wire, through the ring. Keep the wire near its middle.');
  await roll(3.5);
  await tell('A and D: left, right. S and W: down, up. Q and E: nearer, away.');
  await page.evaluate(() => {
    const T = lab.task;
    const { points, length } = T.wire;
    const index = (s) => { let best = 0; for (let i = 0; i < points.length; i++) if (T.wire.s(i) <= s) best = i; return best; };
    window.pilots.follow = async (end) => {
      const goal = () => ({ place: points[index(Math.min(T.at + 0.006, length + 0.02))].clone() });
      return await steer(goal, { tol: 0.0012, slow: 0, until: () => T.at >= end * length || T.state === 'done', most: 60 }) && `touches ${T.touches}, ${T.time.toFixed(1)} s`;
    };
  });
  await play('follow', [0.2]);
  await tell('The time starts when the ring leaves the black sleeve. A touch buzzes, lights up and is counted.');
  await play('follow', [0.55]);
  await tell('Hold Shift to move slowly through the bends.');
  await page.evaluate(() => { const old = window.steer; window.steer = (g, o) => old(() => ({ ...g(), gentle: true }), o); });
  await play('follow', [0.8], 2);
  await tell('The run ends on the black sleeve at the other end.');
  await play('follow', [1.2], 2);
  await tell('The panel shows your run: touches, time, and how far the wire was from the middle.');
  await roll(4);
  await tell('Whole robot: see all seven joints. Drag the picture to look around, scroll to come closer.');
  await press('#whole');
  await roll(2.5);
  await tell('Single joints (T): each pair of keys turns one joint. This is much harder.');
  await press('#again');
  await press('#joint');
  await page.evaluate(() => { window.pilots.hold = async (k, s) => { keys(new Set([k])); for (let t = 0; t < s; t += 0.016) await F(); keys(new Set()); for (let i = 0; i < 10; i++) await F(); }; });
  await play('hold', ['d', 0.9]);
  await play('hold', ['a', 0.9]);
  await tell('Start again puts the ring back. Your results are kept under My results.');
  await press('#again');
  await roll(2.5);
}

async function chips() {
  await labPilots();
  await page.evaluate(async () => {
    const { BOARD, MAT, PLACES } = await import('/src/chip-task.js');
    const T = lab.task;
    const chip = (id) => T.chips.find((c) => c.id === id);
    const spot = (id) => PLACES.find((p) => p.id === id);
    const head = (c) => { const x = new V3(1, 0, 0).applyQuaternion(c.quaternion); return Math.atan2(-x.z, x.x); };
    const high = 0.045;
    Object.assign(window.pilots, {
      over: (id) => steer(() => { const c = chip(id); return { place: new V3(c.position.x, high, c.position.z), turn: fold(head(c) - facing(), Math.PI) }; }),
      down: (id) => steer(() => { const c = chip(id); return { place: new V3(c.position.x, MAT.top + 0.0004, c.position.z), turn: 0 }; }, { slow: 0.006 }),
      take: () => hand('o', () => T.held),
      drop: () => hand('p', () => !T.held && T.turn < 0.55, true),
      up: () => { const p = where().setY(high); return steer(() => ({ place: p, turn: 0 }), { tol: 0.002 }); },
      carry: (id) => steer(() => { const c = chip(id), s = spot(id); return { place: where().add(new V3(s.x - c.position.x, high - c.position.y, s.z - c.position.z)), turn: fold(s.turn * Math.PI / 180 - head(c), 2 * Math.PI) }; }, { tol: 0.0002 }),
      lower: async (id) => { const c = chip(id), s = spot(id); await steer(() => ({ place: where().add(new V3(s.x - c.position.x, BOARD.top + 0.0003 - c.position.y, s.z - c.position.z)), turn: fold(s.turn * Math.PI / 180 - head(c), 2 * Math.PI) }), { tol: 0.00009, slow: 0.012 }); },
      report: async (id) => JSON.stringify(chip(id).report),
    });
  });
  await begin('Chip placement. This demo is played by a script, with the same keys that you use.');
  await tell('Three chips lie on the blue mat. Each belongs on its own gold pads.');
  await roll(3);
  await tell('A and D: left, right. S and W: down, up. Q and E: nearer, away. J and L: turn.');
  await play('over', ['U1']);
  await tell('The small picture looks straight down. Go down until the fingers stand beside the chip.');
  await play('down', ['U1']);
  await tell('O closes the gripper, P opens it. It takes the chip by its two ends without pins.');
  await play('take');
  await play('up');
  await tell('Carry the chip over its pads. The dot marks pin 1.');
  await play('carry', ['U1']);
  await tell('Hold Shift near the board: the arm moves at a twentieth of its speed.');
  await play('lower', ['U1'], 4);
  await tell('Let go when the chip is on the board. Dropped from higher than 2 mm counts as a drop.');
  await play('drop');
  await play('report', ['U1']);
  await play('up');
  for (const id of ['U2', 'U3']) {
    await tell(id === 'U2' ? 'This chip lies crooked. Turn the gripper first, so that the fingers close along it.' : 'The last and smallest chip. A pin may stick out over its pad by a quarter of its width.');
    for (const step of ['over', 'down', 'take', 'up', 'carry', 'lower', 'drop', 'report', 'up']) await play(step, step === 'take' || step === 'drop' || step === 'up' ? [] : [id], step === 'lower' ? 8 : step === 'take' ? 1 : 2);
  }
  await tell('Finish measures every chip: how far off, how crooked, and the worst pin.');
  await press('#finish');
  await roll(4.5);
  await tell('Start again puts the chips back on the mat.');
  await press('#again');
  await roll(2);
}

async function gears() {
  await labPilots();
  await page.evaluate(async () => {
    const { HOLDER, TAB, misfit } = await import('/src/gear-task.js');
    const T = lab.task;
    const high = 0.05;
    const w = (i) => T.wheels[i];
    const still_ = (o = {}) => { const p = where(); return { place: p, turn: 0, ...o }; };
    const toPin = (i, y) => () => {
      const wheel = w(i), pin = T.pin(i);
      const turn = i ? -misfit(w(i - 1), { ...wheel, position: { x: pin.x, z: pin.z } }) * 2 * Math.PI / wheel.leaves : 0;
      return { place: where().add(new V3(pin.x - wheel.position.x, y - wheel.position.y, pin.z - wheel.position.z)), turn: -turn };
    };
    window.inTheWay = () => { const h = T.hand, q = tool().getWorldQuaternion(new lab.arms.left.start.turn.constructor()); const p = where(); const side = T.active === 'left' ? 1 : -1; return JSON.stringify({ active: T.active, tab: h.tab, half: h.half, tips: T.underTips(p, q, h.half), p: p.toArray(), tabAt: T.tab(side), plate: T.plate, facing: facing(), tilt: new V3(1, 0, 0).applyQuaternion(q).y, bump: T.bump(p, q) }); };
    Object.assign(window.pilots, {
      swap: () => tap('h'),
      rise: () => { const p = where().setY(high); return steer(() => still_({ place: p }), { tol: 0.002 }); },
      overWheel: (i) => steer(() => ({ place: new V3(w(i).position.x, high, w(i).position.z), turn: 0 }), { tol: 0.0006 }),
      toWheel: (i) => steer(() => { const hub = w(i).parts.find((p) => p.kind === 'hub'); return { place: new V3(w(i).position.x, w(i).position.y + (hub.low + hub.top) / 2, w(i).position.z), turn: 0 }; }, { tol: 0.0004, slow: 0.006 }),
      take: () => hand('o', () => T.hand.held),
      overTab: () => { const side = T.active === 'left' ? 1 : -1; return steer(() => ({ place: new V3(T.tab(side).x, high, T.tab(side).z), turn: 0 }), { tol: 0.001 }); },
      toTab: () => { const side = T.active === 'left' ? 1 : -1; return steer(() => ({ place: new V3(T.tab(side).x, HOLDER.base + TAB.high * 0.55, T.tab(side).z), turn: 0 }), { tol: 0.0006 }); },
      hold: () => hand('o', () => T.hand.tab),
      free: () => hand('p', () => !T.hand.tab && !T.hand.held && T.hand.half > 0.0075, false),
      open: () => hand('p', () => T.hand.half > 0.0085),
      let: () => hand('p', () => !T.hand.held && T.hand.half > 0.003, true),
      overPin: (i) => steer(toPin(i, HOLDER.top + 0.012), { tol: 0.0003 }),
      set: (i) => steer(toPin(i, HOLDER.top + 0.0002), { tol: 0.00005, slow: 0.014, until: () => T.below(w(i), w(i).position, w(i).angle).room < 0.0003 && w(i).position.y < HOLDER.top + 0.0008 }),
      report: async (i) => `seated ${w(i).seated}, state ${T.state}, clashes ${T.clashes}, misses ${T.misses}, slips ${T.slips}, bumps ${T.bumps}`,
    });
  });
  await begin('Watch gears. This demo is played by a script, with the same keys that you use.');
  await tell('Three wheels go on their pins, the first wheel first. A wheel may be 0.15 mm beside its pin, no more.');
  await roll(3.5);
  await tell('H changes the hand. The right hand holds the holder by its tab, or it slides away.');
  await play('swap');
  await play('overTab', [], 2); await play('toTab', [], 2); await play('hold');
  await tell('H again: the left hand takes the first wheel by its hub. O closes, P opens.');
  await play('swap');
  await play('overWheel', [0], 2); await play('toWheel', [0], 2); await play('take');
  await tell('Bring the wheel over its pin. The small picture looks straight down and comes closer.');
  await play('rise', [], 2); await play('overPin', [0], 2);
  await tell('Hold Shift for the last millimetres. Then let go.');
  await play('set', [0], 4); await play('let'); await play('report', [0]); await play('rise', [], 2);
  await tell('The second wheel lies on the right. So now the left hand holds, and the right hand works.');
  await play('open', [], 4); await play('overTab', [], 4); await play('toTab', [], 4); await play('hold', [], 2); await play('swap');
  await play('free', [], 2); await play('rise', [], 4);
  await play('overWheel', [1], 4); await play('toWheel', [1], 4); await play('take', [], 2); await play('rise', [], 4);
  await tell('J and L turn the wheel, so that its small teeth fit between those of the wheel below.');
  await play('overPin', [1], 2); await play('set', [1], 4); await play('let'); await play('report', [1]); await play('rise', [], 2);
  await tell('Change hands once more for the third wheel.');
  await play('open', [], 4); await play('overTab', [], 4); await play('toTab', [], 4); await play('hold', [], 2); await play('swap');
  await play('free', [], 2); await play('rise', [], 4);
  await play('overWheel', [2], 4); await play('toWheel', [2], 4); await play('take', [], 2); await play('rise', [], 4);
  await play('overPin', [2], 4); await play('set', [2], 4); await play('let'); await play('report', [2]);
  await tell('All three wheels run. The panel shows time, drops, slips and teeth that met.');
  await play('rise');
  await roll(5);
  await tell('Whole robot shows both arms. Start again puts the wheels back on their trays.');
  await press('#whole');
  await roll(3);
}

// ---------------------------------------------------------------- the surgery

async function surgery() {
  const tool = (name) => press('#hand-tools button', name);
  const at = (dx, dz) => page.evaluate(async ([x, z]) => {
    const G = await import('/src/theatre-layout.js');
    const t = theatre.table, N = G.PORTS.ECM, V = N.constructor, R = t.ray.constructor;
    const r = new R(new V(N.x + x, 1.4, N.z + z), new V(0, -1, 0));
    const y = r.intersectObjects(t.skin, false)[0].point.y - (1 - t.gas) * G.lift(N.x + x, N.z + z);
    const q = new V(N.x + x, y, N.z + z).project(t.camera);
    const c = document.querySelector('#view').getBoundingClientRect();
    return [c.left + (q.x + 1) / 2 * c.width, c.top + (1 - q.y) / 2 * c.height];
  }, [dx, dz]);
  let [mx, my] = [800, 500];
  const move = async ([x, y], seconds = 0.5, rate = 1) => {
    await page.evaluate(() => { document.querySelector('#film-hand').style.display = 'block'; });
    const n = Math.max(1, Math.round(seconds * 30));
    const [x0, y0] = [mx, my];
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      [mx, my] = [x0 + (x - x0) * k, y0 + (y - y0) * k];
      await page.mouse.move(mx, my);
      await page.evaluate(([l, t]) => { Object.assign(document.querySelector('#film-hand').style, { left: `${l}px`, top: `${t}px` }); }, [mx, my]);
      await picture(rate);
    }
  };
  const button = async (down) => { await page.mouse[down ? 'down' : 'up'](); await page.evaluate((d) => document.querySelector('#film-hand').classList.toggle('down', d), down); await roll(0.13); };
  const click = async (spot, seconds, rate) => { await move(await at(...spot), seconds, rate); await button(true); await button(false); await roll(0.25); };
  const noHand = () => page.evaluate(() => { document.querySelector('#film-hand').style.display = 'none'; });

  await tell('SurgiNeer. This demo is played by a script. The long parts are sped up.');
  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '30%', top: 'auto', bottom: '84px' }); });
  await roll(2.2);
  await press('#enter');
  await roll(1.2);
  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '30%', top: 'auto', bottom: '190px' }); });
  await tell('Walk with W A S D and look with the mouse. First go to the patient, then press E.');
  await page.evaluate(async () => {
    const { BODY, USE_REACH } = await import('/src/theatre-layout.js');
    const { pushOut } = await import('/src/walk.js');
    const free = (x, z) => { const [a, b] = pushOut(x, z, BODY + 0.01, theatre.room.solids); return Math.hypot(a - x, b - z) < 1e-6; };
    /** The shortest way on a grid of 10 cm. */
    const wayTo = (x, z) => {
      const me = theatre.me, S = 0.1, id = (i, k) => `${i},${k}`;
      const from = [0, 0], came = new Map([[id(0, 0), null]]), queue = [from];
      for (const at of queue) {
        const [px, pz] = [me.x + at[0] * S, me.z + at[1] * S];
        if (Math.hypot(px - x, pz - z) < USE_REACH - 0.1) { const way = []; for (let a = at; a; a = came.get(id(...a))) way.unshift([me.x + a[0] * S, me.z + a[1] * S]); return way; }
        for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const n = [at[0] + i, at[1] + k];
          if (came.has(id(...n)) || Math.abs(n[0]) > 90 || Math.abs(n[1]) > 90 || !free(me.x + n[0] * S, me.z + n[1] * S)) continue;
          came.set(id(...n), at); queue.push(n);
        }
      }
      throw new Error('no way through the room');
    };
    window.pilots.walk = async (gx, gz) => {
      const me = theatre.me;
      const way = wayTo(gx, gz);
      for (let t = 0; t < 40 && Math.hypot(me.x - gx, me.z - gz) > USE_REACH - 0.08; t += 0.016) {
        while (way.length > 1 && Math.hypot(way[0][0] - me.x, way[0][1] - me.z) < 0.3) way.shift();
        const [x, z] = way[0];
        const [dx, dz] = [x - me.x, z - me.z];
        const e = Math.atan2(Math.sin(Math.atan2(-dx, -dz) - me.yaw), Math.cos(Math.atan2(-dx, -dz) - me.yaw));
        me.yaw += Math.max(-0.03, Math.min(0.03, e));
        const go = Math.abs(e) < 0.5;
        dispatchEvent(new KeyboardEvent(go ? 'keydown' : 'keyup', { key: 'w', code: 'KeyW' }));
        showKeys(new Set(go ? ['w'] : []));
        await F();
      }
      dispatchEvent(new KeyboardEvent('keyup', { key: 'w', code: 'KeyW' }));
      showKeys(new Set());
      return `at ${me.x.toFixed(2)} ${me.z.toFixed(2)}, prompt ${!document.querySelector('#prompt').hidden}`;
    };
    window.pilots.key = async (k) => { dispatchEvent(new KeyboardEvent('keydown', { key: k })); showKeys(new Set([k])); for (let i = 0; i < 20; i++) await F(); dispatchEvent(new KeyboardEvent('keyup', { key: k })); showKeys(new Set()); };
  });
  await play('walk', await page.evaluate(async () => (await import('/src/theatre-layout.js')).BEDSIDE), 2);
  await roll(0.5);
  await play('key', ['e']);
  await roll(0.8);
  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '354px', top: 'auto', bottom: '84px' }); });

  await tell('Phase 1, at the table. Choose a tool in the panel, then work with the mouse on the patient.');
  await tool('Check patient');
  await roll(1);
  await tell('Knife: hold the button and draw a cut of about 2 cm at the navel.');
  await tool('Knife');
  await move(await at(0, -0.01), 0.8); await button(true); await move(await at(0, 0.01), 0.8); await button(false);
  await roll(0.4);
  await tell('Retractors: open the layers one by one. Then put the camera port in.');
  await tool('Retractors');
  for (let i = 0; i < 3; i++) await click([0, 0], 0.2);
  await tool('Port'); await click([0, 0], 0.4); await roll(0.8); await check('port');
  await tell('Gas: choose 12 mmHg with plus and minus, then press Start gas.');
  await tool('Gas');
  for (let i = 0; i < 4; i++) { await page.locator('#more-gas').evaluate((b) => { b.style.outline = '3px solid #ffc46b'; b.click(); }); await roll(0.35); }
  await page.locator('#more-gas').evaluate((b) => { b.style.outline = ''; });
  await press('#start-gas');
  await roll(2.4, 2); await check('gas');
  await tell('Camera, by hand: look inside through the port. Then press Pause and look.');
  await tool('Camera, by hand'); await click([0, 0], 0.4); await tool('Pause and look'); await roll(0.8); await check('looked');
  const P = await page.evaluate(async () => (await import('/src/access.js')).PLACES);
  await tell('Three more ports: point the camera at a pen mark first, so that you see the port come in.');
  for (const n of ['hook', 'maryland', 'helper']) { await tool('Camera, by hand'); await click(P[n], 0.6); await tool('Port'); await click(P[n], 0.3); await roll(0.8); }
  await check('ports');
  await tell('Tilt table: head up, and right side up. It must be tilted before the robot is docked.');
  await tool('Tilt table'); await noHand(); await press('#tilt button', 'Head up'); await press('#tilt button', 'Right side up'); await roll(2); await check('tilt');
  await tell('Dock robot: its arms take the ports.');
  await tool('Dock robot'); await roll(3, 2); await check('dock');
  await tell('Put in the endoscope first, then the hook and the Maryland while you watch.');
  for (const [t, n] of [['Endoscope', 'camera'], ['Hook', 'hook'], ['Maryland', 'maryland']]) { await tool(t); await click(P[n], 0.5); await roll(1.5, 2); }
  await check('phase 1');
  await noHand();
  await roll(0.6);
  await press('#step-back');
  await roll(0.6);

  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '30%', top: 'auto', bottom: '190px' }); });
  await tell('Now go to the surgeon console at the other end of the room, and press E.');
  await play('walk', await page.evaluate(async () => (await import('/src/theatre-layout.js')).CONSOLE), 4); await play('key', ['e']); await roll(2.4);
  await page.evaluate(() => { Object.assign(document.querySelector('#film').style, { left: '354px', top: 'auto', bottom: '84px' }); });
  if (await page.evaluate(() => theatre.mode()) !== 'robot') throw new Error('not at the console');
  await page.evaluate(() => {
    const T = window.theatre, V = T.panel.step.constructor, D = T.dissection.dissection;
    const O = T.field.anatomy.root.position;
    const A = T.field.anatomy, o = A.organs, S = A.sheet;
    const wait = window.pilots.wait;
    const SAFE = 0.0013;
    const gripper = () => T.cart.arms.PSM2, hook = () => T.cart.arms.PSM1;
    async function go(name, to, sec = 3, stop = () => false) {
      const arm = T.cart.arms[name], goal = to.clone().add(O);
      for (let t = 0; t < sec; t += 0.016) {
        const d = goal.clone().sub(arm.tipPosition());
        if (d.length() < 3e-4) break;
        T.exposure.guard(arm, () => { arm.moveTip(d.clampLength(0, 0.04 * 0.016)); return true; });
        await F();
        if (stop()) break;
      }
      return arm.tipPosition().sub(goal).length();
    }
    async function burn(s, stop = () => false) { showKeys(new Set(['f'])); T.dissection.pushed = true; for (let t = 0; t < s && !stop(); t += 0.016) await F(); T.dissection.pushed = false; showKeys(new Set()); await F(); }
    const point = (a, i) => new V().fromArray(a, 3 * i);
    async function dab(p, away, stop, seconds) { await go('PSM1', p.clone().addScaledVector(away, 0.004), 1.5); await go('PSM1', p, 1, stop); }
    async function face(part, share) {
      const side = part === 'front' ? 1 : -1;
      const skip = new Set();
      const enough = () => S.gone(part) >= share && (part !== 'front' || share < 0.8 || S.gone('window') >= 0.9);
      for (let n = 0; n < 60 && !enough(); n++) {
        const tip = hook().tipPosition().sub(O);
        let best = [1e9, -1];
        for (let r = 11; r < (side > 0 ? 42 : 34); r++) for (let a = 1; a < 16; a++) {
          const i = r * 57 + (side > 0 ? a : 56 - a);
          if (S.left.getX(i) < 0.4 || skip.has(i)) continue;
          const d = point(S.base, i).distanceTo(tip);
          if (d < best[0]) best = [d, i];
        }
        const i = best[1];
        if (i < 0) break;
        const p = point(S.base, i);
        const nrm = new V().fromBufferAttribute(S.mesh.geometry.attributes.normal, i);
        const before = S.gone(part);
        await dab(p, nrm, () => S.caught >= 0);
        const eye = T.field.camera.position.clone().sub(O).sub(p).normalize();
        await go('PSM1', p.clone().addScaledVector(nrm.clone().add(eye).normalize(), 0.0045), 0.6);
        if (S.caught >= 0) await burn(0.45);
        if (S.gone(part) - before < 1e-6) skip.add(i);
      }
      return `${part} ${S.gone(part).toFixed(2)}, mistakes ${JSON.stringify(D.mistakes.map((m) => m.text))}`;
    }
    Object.assign(window.pilots, {
      face,
      async grip(way) { const arm = gripper(); arm.set('jaw', 0.5); await F(); await go('PSM2', T.exposure.anatomy.organs.neck); arm.set('jaw', 0.05); await F(); await go('PSM2', arm.tipPosition().sub(O).add(new V(...way))); await wait(1.2); },
      async release() { gripper().set('jaw', 0.5); await wait(0.8); },
      async park() { await go('PSM1', new V(-0.01, 0.05, -0.035), 2); },
      async aside() { await go('PSM1', new V(-0.02, 0.05, -0.04), 2); },
      async bed() {
        const bad = new Set();
        for (let n = 0; n < 60 && !D.done.freed; n++) {
          const tip = hook().tipPosition().sub(O);
          let best = [1e9, -1];
          for (const k of o.lower) { if (!o.tissue.linkAlive[k] || bad.has(k)) continue; const d = o.point(o.tissue.linkVertex[k]).distanceTo(tip); if (d < best[0]) best = [d, k]; }
          const k = best[1];
          if (k < 0) break;
          const was = o.freed;
          const inside = () => o.depthIn(hook().tipPosition().sub(O)); // metres in the gallbladder. Its wall forgives a little
          for (const share of [0.5, 0.35, 0.2, 0.1]) { // closer to the liver when the tip would be in it
            await go('PSM1', point(o.tissue.linkAnchor, k).lerp(o.point(o.tissue.linkVertex[k]), share), 2);
            if (inside() < SAFE) { await burn(0.42, () => inside() > SAFE + 0.0003); break; }
          }
          if (o.freed <= was) bad.add(k);
        }
        return `freed ${D.done.freed}, mistakes ${JSON.stringify(D.mistakes.map((m) => m.text))}`;
      },
    });
  });
  const seen = (id) => page.evaluate((i) => { const A = theatre.exposure.anatomy; const v = A.landmark(i).add(A.root.position).project(theatre.field.camera); const c = document.querySelector('#view').getBoundingClientRect(); return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height]; }, id);
  await tell('Phase 2, at the console. Assistant: lift raises the liver and the gallbladder.');
  await press('#lift'); await roll(2); await check('lift');
  await tell('Maryland (1) in the left hand holds the neck of the gallbladder: O closes the jaws, P opens them.');
  await press('#left'); await play('grip', [[0.012, -0.003, -0.009]], 2); await check('front');
  await tell('Pull it to one side to see the front, then to the other side to see the back.');
  await play('release', [], 2); await play('grip', [[-0.018, 0.004, 0.01]], 2); await check('back');
  await tell('Landmarks: press the button, then click on the part that the panel asks for.');
  await press('#point');
  for (const id of ['sulcus', 'segment4', 'fissure', 'node', 'duodenum']) { await move(await seen(id), 0.6); await button(true); await button(false); await roll(0.3); }
  await noHand(); await check('landmarks');
  await tell('Pause and check, then go on to phase 3.');
  await press('#check'); await press('#go-3'); await roll(0.8); await check('phase 3');

  await tell('Phase 3. Hook (2) in the right hand clears the fatty tissue around the duct and the artery.');
  await press('#right');
  await tell('Tip control (T): steer the tip as you see it on screen. Single joints moves one joint with each pair of keys.');
  await press('#tip');
  await roll(1);
  await tell('Touch the fatty tissue with the hook, lift it a little, and hold F for the current.');
  await play('release', [], 2); await play('grip', [[-0.018, 0.004, 0.01]], 2);
  await play('face', ['back', 0.12]);
  await tell('Clear the fat behind the gallbladder. Short touches, always away from the bile duct.');
  await play('face', ['back', 0.85], 24, 60);
  await tell('Then the front. Turn the gallbladder over with the Maryland first.');
  await play('park', [], 4); await play('release', [], 4); await play('grip', [[0.012, -0.003, -0.009]], 2);
  await play('face', ['front', 0.85], 24, 60);
  await tell('Free the lower third of the gallbladder from the liver.');
  await play('bed', [], 24, 60);
  await tell('Hint, at any time, lights up what comes next. Now show both sides once more.');
  await play('park', [], 2); await play('release', [], 2); await play('grip', [[0.012, -0.003, -0.009]], 2); await play('aside', [], 2);
  await play('release', [], 2); await play('grip', [[-0.018, 0.004, 0.01]], 2); await check('both views');
  await tell('Only two structures enter the gallbladder. Confirm critical view ends the case.');
  await press('#confirm'); await roll(1.5); await check('confirm');
  await page.evaluate(() => { document.querySelector('#film').style.opacity = 0; });
  await roll(5);
}
