// Teaches the AI of the wire task by reinforcement learning (PPO, Schulman et al. 2017), with the rules of the level itself.
// node tools/train-wire.js <out folder> [rounds] [seed]. Needs nothing but Node. The level's own wire is never used in the training.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Quaternion, Vector3 } from 'three';
import { ACTIONS, EVERY, FreeRing, Pilot, SENSES, sense, think, wishOf } from '../src/wire-ai.js';
import { bendWire } from '../src/wire-task.js';

const WORKERS = 10;
const STEPS = 2048; // decisions of each worker in a round
const [GAMMA, LAMBDA, CLIP] = [0.98, 0.95, 0.2];
const MOST = 400; // decisions in one try: 20 seconds
const SIZES = [SENSES, 32, 32];

export function randomFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const bell = (random) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/** A wire with random pieces and bends, no corner sharper than 60 degrees. */
export function randomWire(random) {
  const between = (a, b) => a + (b - a) * random();
  const wayOf = ([up, near]) => { const [u, n] = [up * Math.PI / 180, near * Math.PI / 180]; return new Vector3(Math.cos(u) * Math.sin(n), Math.sin(u), -Math.cos(u) * Math.cos(n)); };
  const bends = [[between(-20, 20), between(-20, 20)]];
  while (bends.length < 5) { const next = [between(-50, 50), between(-40, 40)]; if (wayOf(next).angleTo(wayOf(bends.at(-1))) < Math.PI / 3) bends.push(next); }
  return bendWire(bends.map(() => between(0.03, 0.05)), bends);
}

/** The reward for one decision. All numbers are ours. */
function rewardOf(ring, before, event) {
  const { task } = ring;
  const off = ring.offNow / 0.00875; // 1: the wire is at the ring's metal
  return 100 * (task.at - before.at) - 0.15 * off * off - 0.03 * ring.way().angleTo(ring.along) - (event.touch ? 3 : 0) - (task.touching ? 0.3 : 0) + (event.done ? 3 : 0) - 0.02;
}

function decide(ring, wish, random) {
  const before = { at: ring.task.at };
  const event = { touch: false, done: false };
  const frames = 2 + Math.floor(random() * 4); // computers draw at different speeds
  for (let i = 0; i < frames; i++) { const e = ring.update(EVERY / frames, wish); if (e) event[e] = true; }
  const { points, index } = ring.task.wire;
  const i = index(ring.task.at);
  ring.offNow = points[i].distanceTo(ring.place);
  ring.along = new Vector3().subVectors(points[Math.min(points.length - 1, i + 4)], points[Math.max(0, i - 4)]).normalize();
  if (ring.way().dot(ring.along) < 0) ring.along.negate();
  return { reward: rewardOf(ring, before, event), done: event.done };
}

// ------------------------------------------------------------ the learner's tries, in several threads

if (!isMainThread) {
  const random = randomFrom(workerData.seed);
  let [ring, count] = [null, 0];
  const begin = () => {
    ring = new FreeRing(randomWire(random));
    const { task } = ring;
    if (random() < 0.7) { // somewhere on the wire, a little crooked
      ring.restart(random() * task.wire.length * 0.95);
      ring.turn.premultiply(new Quaternion().setFromAxisAngle(new Vector3(bell(random), bell(random), bell(random)).normalize(), 0.35 * random()));
      ring.place.add(new Vector3(bell(random), bell(random), bell(random)).setLength(0.004 * random()));
      if (!task.settle(ring.place, ring.way())) ring.restart();
    }
    count = 0;
  };
  begin();
  parentPort.on('message', ({ policy, value, spread }) => {
    const data = { x: [], a: [], logp: [], r: [], v: [], end: [] };
    let [tries, total, sum] = [0, 0, 0];
    for (let n = 0; n < STEPS; n++) {
      const x = sense(ring.task, ring.place, ring.turn, ring.speed, ring.gap);
      const mean = think(policy, x);
      const a = mean.map((m, i) => m + Math.exp(spread[i]) * bell(random));
      const { reward, done } = decide(ring, wishOf(a), random);
      count += 1; sum += reward;
      data.x.push(x); data.a.push(a); data.v.push(think(value, x)[0]); data.r.push(reward);
      data.logp.push(a.reduce((s, ai, i) => s - 0.5 * ((ai - mean[i]) / Math.exp(spread[i])) ** 2 - spread[i], 0));
      const late = count >= MOST;
      if (late && !done) data.r[n] += GAMMA * think(value, sense(ring.task, ring.place, ring.turn, ring.speed, ring.gap))[0]; // out of time is not the fault of the last move
      data.end.push(done || late);
      if (done || late) { tries += 1; total += sum; sum = 0; begin(); }
    }
    let [gain, next] = [0, think(value, sense(ring.task, ring.place, ring.turn, ring.speed, ring.gap))[0]];
    const [adv, goal] = [new Array(STEPS), new Array(STEPS)];
    for (let n = STEPS - 1; n >= 0; n--) {
      const go = data.end[n] ? 0 : 1;
      gain = data.r[n] + GAMMA * next * go - data.v[n] + GAMMA * LAMBDA * go * gain;
      [adv[n], goal[n], next] = [gain, gain + data.v[n], data.v[n]];
    }
    parentPort.postMessage({ x: data.x, a: data.a, logp: data.logp, adv, goal, reward: data.r.reduce((s, r) => s + r, 0) / STEPS });
  });
}

// ------------------------------------------------------------ the network and how it changes

const makeNet = (sizes, random, last) => sizes.slice(1).map((n, l) => ({ w: Float64Array.from({ length: n * sizes[l] }, () => bell(random) / Math.sqrt(sizes[l]) * (l === sizes.length - 2 ? last : 1)), b: new Float64Array(n) }));
const zeros = (net) => net.map(({ w, b }) => ({ w: new Float64Array(w.length), b: new Float64Array(b.length) }));

/** Adds the gradient of sum(output * push(output)) to grad, by going back through the layers. Returns the output. */
export function learn(net, x, push, grad) {
  const states = [x];
  net.forEach(({ w, b }, l) => {
    const [from, y] = [states.at(-1), new Float64Array(b.length)];
    for (let i = 0; i < b.length; i++) { let s = b[i]; for (let j = 0; j < from.length; j++) s += w[i * from.length + j] * from[j]; y[i] = l < net.length - 1 ? Math.tanh(s) : s; }
    states.push(y);
  });
  let d = push(states.at(-1));
  for (let l = net.length - 1; l >= 0; l--) {
    const [from, { w }, g, back] = [states[l], net[l], grad[l], new Float64Array(states[l].length)];
    for (let i = 0; i < d.length; i++) {
      g.b[i] += d[i];
      for (let j = 0; j < from.length; j++) { g.w[i * from.length + j] += d[i] * from[j]; back[j] += d[i] * w[i * from.length + j]; }
    }
    if (l) for (let j = 0; j < back.length; j++) back[j] *= 1 - from[j] * from[j];
    d = back;
  }
  return states.at(-1);
}

/** Adam, for a list of arrays. */
class Adam {
  constructor(arrays) { this.arrays = arrays; this.m = arrays.map((a) => new Float64Array(a.length)); this.v = arrays.map((a) => new Float64Array(a.length)); this.t = 0; }
  step(grads, rate) {
    this.t += 1;
    const size = Math.sqrt(grads.reduce((s, g) => s + g.reduce((q, v) => q + v * v, 0), 0));
    const cut = Math.min(1, 0.5 / (size + 1e-9)); // no wild jumps
    this.arrays.forEach((a, k) => { const [m, v, g] = [this.m[k], this.v[k], grads[k]]; for (let i = 0; i < a.length; i++) {
      const gi = g[i] * cut; m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi;
      a[i] -= rate * (m[i] / (1 - 0.9 ** this.t)) / (Math.sqrt(v[i] / (1 - 0.999 ** this.t)) + 1e-8);
    } });
  }
}
const flat = (net) => net.flatMap(({ w, b }) => [w, b]);

/** Runs a pilot on wires, without chance. pilotOf: makes one with steer(), as Pilot has. shake: metres of random error in where it thinks the ring is. late: seconds until its wish reaches the arm. */
export function exam(pilotOf, wires, { shake = 0, late = 0, random = Math.random } = {}) {
  const all = wires.map((wire) => {
    const [ring, pilot] = [new FreeRing(wire), pilotOf()];
    const [seen, queue] = [new Vector3(), Array(Math.round(late * 60)).fill(wishOf(ACTIONS.map(() => 0)))];
    for (let t = 0; t < 40 && ring.task.state !== 'done'; t += 1 / 60) {
      seen.copy(ring.place); if (shake) seen.add(new Vector3(bell(random), bell(random), bell(random)).multiplyScalar(shake));
      queue.push(pilot.steer(1 / 60, ring.task, seen, ring.turn, ring.speed, ring.gap));
      ring.update(1 / 60, queue.shift());
    }
    return { ...ring.task.result(), done: ring.task.state === 'done', along: ring.task.farthest / wire.length };
  });
  const mean = (f) => +(all.reduce((s, r) => s + f(r), 0) / all.length).toFixed(3);
  return { finished: mean((r) => Number(r.done)), clean: mean((r) => Number(r.done && !r.touches)), touches: mean((r) => r.touches), time: mean((r) => r.time), off: mean((r) => r.offMean), along: mean((r) => r.along) };
}

if (isMainThread && process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, rounds = 300, seed = 1] = [process.argv[2], ...process.argv.slice(3).map(Number)];
  mkdirSync(out, { recursive: true });
  const random = randomFrom(seed);
  const [policy, value] = [makeNet([...SIZES, ACTIONS.length], random, 0.01), makeNet([...SIZES, 1], random, 1)];
  const spread = new Float64Array(ACTIONS.length).fill(-0.5); // log of how much it tries things out
  const [adamP, adamV] = [new Adam([...flat(policy), spread]), new Adam(flat(value))];
  const workers = Array.from({ length: WORKERS }, (_, i) => new Worker(new URL(import.meta.url), { workerData: { seed: seed * 1000 + i } }));
  for (const w of workers) w.on('error', (e) => { throw e; });
  const fromTest = randomFrom(987654); // wires for the exam, never used in the training
  const wires = Array.from({ length: 30 }, () => randomWire(fromTest));
  const plain = (net) => net.map(({ w, b }) => ({ w: [...w].map((v) => +v.toFixed(4)), b: [...b].map((v) => +v.toFixed(4)) }));
  const [curve, began] = [[], Date.now()];
  for (let round = 0; round <= rounds; round++) {
    if (round <= 10 || round % 10 === 0) {
      const e = exam(() => new Pilot(plain(policy)), wires);
      curve.push({ round, decisions: round * WORKERS * STEPS, ...e });
      writeFileSync(`${out}/brain-${round}.json`, JSON.stringify(plain(policy)));
      writeFileSync(`${out}/curve.json`, JSON.stringify(curve));
      console.log(round, JSON.stringify(e), 'level', JSON.stringify(exam(() => new Pilot(plain(policy)), [bendWire()])), 'spread', [...spread].map((v) => Math.exp(v).toFixed(2)).join(' '), `${((Date.now() - began) / 1000).toFixed(0)} s`);
    }
    if (round === rounds) break;
    const parts = await Promise.all(workers.map((w) => new Promise((done) => { w.once('message', done); w.postMessage({ policy, value, spread }); })));
    const all = Object.fromEntries(['x', 'a', 'logp', 'adv', 'goal'].map((k) => [k, parts.flatMap((p) => p[k])]));
    const n = all.x.length;
    const mid = all.adv.reduce((s, v) => s + v, 0) / n;
    const wide = Math.sqrt(all.adv.reduce((s, v) => s + (v - mid) ** 2, 0) / n) + 1e-8;
    const rate = 3e-4 * (1 - 0.9 * round / rounds);
    const order = Array.from({ length: n }, (_, i) => i);
    let far = 0;
    for (let epoch = 0; epoch < 6 && far < 0.03; epoch++) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      far = 0;
      for (let from = 0; from + 512 <= n; from += 512) {
        const [gp, gv, gs] = [zeros(policy), zeros(value), new Float64Array(spread.length)];
        for (const k of order.slice(from, from + 512)) {
          const adv = (all.adv[k] - mid) / wide;
          learn(policy, all.x[k], (mean) => {
            const z = all.a[k].map((a, i) => (a - mean[i]) / Math.exp(spread[i]));
            const logp = z.reduce((s, zi, i) => s - 0.5 * zi * zi - spread[i], 0);
            const ratio = Math.exp(logp - all.logp[k]);
            far += (ratio - 1 - (logp - all.logp[k])) / n;
            const active = adv > 0 ? ratio < 1 + CLIP : ratio > 1 - CLIP;
            const pull = active ? adv * ratio / 512 : 0;
            z.forEach((zi, i) => { gs[i] -= pull * (zi * zi - 1) + 0.001 / 512; }); // the last part keeps it curious
            return z.map((zi, i) => -pull * zi / Math.exp(spread[i]));
          }, gp);
          learn(value, all.x[k], (v) => [(v[0] - all.goal[k]) / 512], gv);
        }
        adamP.step([...flat(gp), gs], rate);
        adamV.step(flat(gv), rate * 3);
      }
    }
  }
  await Promise.all(workers.map((w) => w.terminate()));
}
