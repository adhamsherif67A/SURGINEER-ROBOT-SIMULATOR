import { remember } from './attempts.js';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { $, say, seconds, startLab, write } from './lab-page.js';
import { LabRobot } from './lab-robot.js';
import specs from './lab-robots.json';
import { FreeRing, NEAR, Pilot, RIGHT } from './wire-ai.js';
import { stages } from './wire-brains.json';
import { WireTask } from './wire-task.js';
import { WireView } from './wire-view.js';

const robot = new LabRobot('panda', specs.panda);
const task = new WireTask();
const view = new WireView(robot, task.wire);
const { tool } = view;
const joints = [1, 2, 3, 4, 5, 6, 7].map((n) => `joint${n}`);
const camera = new PerspectiveCamera(34, 1.25, 0.02, 12); // looks through the ring along the wire
const way = new Vector3();
const mm = (v) => `${v.toFixed(1)} mm`;
const wayOf = (turn) => way.set(0, 1, 0).applyQuaternion(turn);

// ---------------------------------------------------------------- the AI

const PATIENCE = 40; // seconds. An AI that has hardly practised never arrives
let pilot = null; // the AI that steers the arm, or none
let gap = 0;
let watched = 0;
const rival = new FreeRing(); // the AI's ring in a race
const rivalPilot = new Pilot(stages.at(-1).net);
let race = false;
const best = () => `${rival.task.touches} touches, ${seconds(rival.task.time)}`;

/** The AI's ring starts when the learner's time does. */
function runRival(dt) {
  const { task: its } = rival;
  view.ghost.visible = race && task.state !== 'ready';
  if (!view.ghost.visible) return;
  if (its.state !== 'done') {
    const event = rival.update(dt, rivalPilot.steer(dt, its, rival.place, rival.turn, rival.speed, rival.gap));
    if (event === 'done' && task.state !== 'done') write('note', `The AI is there: ${best()}. Go on, and stay off the copper.`);
  }
  view.ghost.position.copy(rival.place);
  view.ghost.quaternion.copy(rival.turn);
  $('rival').textContent = its.state === 'done' ? best() : `${Math.round(100 * Math.max(0, its.farthest) / its.wire.length)} %`;
}

/** who: 'me', 'race' or the number of a stage of the AI. */
function choose(who) {
  race = who === 'race';
  pilot = who in stages ? new Pilot(stages[who].net) : null;
  for (const b of document.querySelectorAll('#who button')) b.setAttribute('aria-pressed', b.value === String(who));
  $('rival-name').hidden = $('rival').hidden = !race;
  lab.restart();
}

function finish() {
  const r = task.result();
  $('r-title').textContent = pilot ? 'The AI’s run' : 'Your run';
  $('r-last').textContent = pilot ? 'The AI steered, so this run is not saved.' : remember(r);
  $('r-ai-name').hidden = $('r-ai').hidden = !race;
  if (race) { while (rival.task.state !== 'done' && rival.task.time < PATIENCE) runRival(1 / 60); $('r-ai').textContent = best(); }
  $('result').hidden = false;
  $('live').hidden = true;
  $('r-touches').textContent = r.touches;
  $('r-touching').textContent = seconds(r.touchTime);
  $('r-time').textContent = seconds(r.time);
  $('r-mean').textContent = mm(r.offMean);
  $('r-worst').textContent = mm(r.offWorst);
  say('good', `Finished with ${r.touches === 1 ? '1 touch' : `${r.touches} touches`} in ${Math.round(r.time)} seconds.`);
  $('answer').scrollIntoView({ block: 'nearest' });
}

const lab = await startLab({
  robot, tool, joints, task, view, camera,
  id: 'wire', from: [0.7, 0.22, 0.75],
  shapes: './lab/panda.glb',
  root: view.root,
  rest: joints.map((name) => robot.get(name)),
  start: { place: task.wire.points[task.wire.points.findIndex((_, i) => task.wire.s(i) >= task.at)], turn: tool.getWorldQuaternion(new Quaternion()) },
  views: { near: [[1.12, 0.43, 0.07], [0.5, 0.195, 0.012]], whole: [[1.95, 0.72, 0.95], [0.22, 0.3, 0]] },
  speeds: { move: 0.04, turn: 0.45, joint: 0.08, slow: 0.25 },
  steer: { yaw: 'Left, right', pitch: 'Down, up', insertion: 'Nearer, away', wrist_yaw: 'Turn', wrist_pitch: 'Tilt', roll: 'Lean' },
  how: { tool: 'You steer the ring as you see it on screen. The computer works out all 7 joints.', single: 'Each pair of keys turns one joint of the arm. This is much harder.' },
  eye: {
    camera, wide: 300,
    aim(place, turn) { // from behind the ring along the wire
      const ahead = wayOf(turn).z < 0 ? way : way.negate();
      camera.position.copy(place).addScaledVector(ahead, -0.105);
      camera.position.y += 0.05;
      camera.lookAt(place);
    },
  },
  settle: (place, turn) => task.settle(place, wayOf(turn)),
  locked: () => task.state === 'done',
  right: RIGHT, near: NEAR,
  auto: (dt, place, turn, speed) => (pilot && task.state !== 'done' ? pilot.steer(dt, task, place, turn, speed, gap) : null),
  restart() {
    task.restart();
    rival.restart(0);
    rivalPilot.reset();
    pilot?.reset();
    [gap, watched] = [0.00875, 0];
    $('rival').textContent = '0 %';
    view.ghost.visible = false;
    view.showMarks([]);
    $('result').hidden = true;
    $('live').hidden = false;
    if (pilot) say('note', stages.find((s) => s.net === pilot.brain).text);
    else say('note', race ? 'You race the AI. Its ring is the blue one, and it starts when you leave the black sleeve.' : 'Move the ring to the right, off the black sleeve. The time starts there. Do not touch the copper.');
  },
  tick(dt, { place, turn, m }) {
    m ??= task.measure(place, wayOf(turn));
    gap = m.gap;
    const wasTouching = task.touching;
    const event = task.update(dt, m);
    if (wasTouching && !task.touching && !event) write('note', 'Free again. Follow the wire to the other end.');
    if (event === 'start' && !pilot) say('note', 'Time runs. Follow the wire to the black sleeve at the other end.');
    if (event === 'touch') { view.showMarks(task.marks); write('mistake', 'Touch. Move the ring off the wire, then go on.'); }
    if (event === 'done') finish();
    if (pilot && task.state !== 'done') {
      const before = watched;
      watched += dt;
      if (before < PATIENCE && watched >= PATIENCE) write('note', 'It is still not there. With so little practice it does not get better by waiting. Choose the next one.');
    }
    runRival(dt);
    view.update(task.touching);
    $('touches').textContent = task.touches;
    $('time').textContent = seconds(task.time);
    $('off').textContent = m.s === null ? '-' : mm(1000 * m.off);
    $('along').textContent = `${Math.round(100 * Math.max(0, task.farthest) / task.wire.length)} %`;
    return { current: task.touching, burning: task.touching };
  },
});
for (const b of document.querySelectorAll('#who button')) b.onclick = () => choose(b.value);
