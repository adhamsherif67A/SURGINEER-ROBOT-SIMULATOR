import { remember } from './attempts.js';
import { Matrix4, Object3D, OrthographicCamera, Quaternion, Vector3 } from 'three';
import { BOARD, ChipTask, opening, PLACES } from './chip-task.js';
import { ChipView } from './chip-view.js';
import { $, say, seconds, startLab, write } from './lab-page.js';
import { LabRobot } from './lab-robot.js';
import specs from './lab-robots.json';

const JAW = 0.4; // radians per second of the finger bars, about 4 cm of opening per second. The real gripper: 2 to 15 cm.
const robot = new LabRobot('ur3e', specs.ur3e);
const task = new ChipTask();
await document.fonts.load('600 40px "Instrument Sans Variable"').catch(() => {}); // printed on the board
const view = new ChipView(task);
const tool = new Object3D(); // the middle between the fingertips
robot.links.gripper.add(tool);
const camera = new OrthographicCamera(-1, 1, 1, -1, 0.02, 0.6);
const place = new Vector3();
let wide = 0.05;

function moveFingers() {
  robot.close(task.turn);
  tool.position.z = opening(task.turn).tip;
}

const mm = (v, n = 2) => `${v.toFixed(n)} mm`;
const share = (v) => `${Math.round(100 * Math.max(0, v))} %`;
const state = (c) => {
  if (c === task.held) return 'in the gripper';
  if (!c.report) return c.position.y < BOARD.top - 0.001 ? 'to be placed' : 'not on its pads';
  const { off, angle, over, wrong, good } = c.report;
  if (wrong) return 'wrong way round';
  return `${mm(off)}, ${angle.toFixed(1)}°, ${good ? 'good' : `pins ${share(over)} off`}`;
};

const EVENTS = {
  start: () => say('note', 'Time runs. Lower the open fingers around a chip, at its two ends without pins.'),
  grip: () => say('note', `${task.held.id} is held. Lift it and carry it to ${task.held.id} on the board. The dot marks pin 1.`),
  crooked: () => write('mistake', 'The fingers are not in line with the chip. Open them a little and turn the gripper.'),
  beside: () => write('mistake', 'Only an edge of the chip is between the fingers. Open them and move over its middle.'),
  pins: () => write('mistake', 'The fingers press on the pins. This would bend them. Open the fingers and turn the gripper by 90 degrees.'),
  drop: () => say('mistake', 'The chip fell. Bring it down to the board before you let go.'),
  down: () => write('note', 'The chip lies beside its place. Pick it up again.'),
  set() {
    const c = lastDown;
    const { off, wrong, good, over } = c.report;
    if (wrong) write('mistake', `${c.id} is the wrong way round. Pin 1, the dot on the chip, belongs at the dot on the board.`);
    else if (!good) write('mistake', `${c.id} is ${mm(off)} off. A pin sticks out by ${share(over)} of its width. Up to 25 % is allowed. Pick it up and try again.`);
    else if (task.complete) say('good', 'All three chips are within the limit. Press Finish, or pick one up again to do it better.');
    else say('good', `${c.id} is good: ${mm(off)} off.`);
  },
};
let lastDown; // the chip that landed last

function finish() {
  if (task.state !== 'running') return;
  task.finish();
  const r = task.result();
  $('r-last').textContent = remember(r);
  const or = (v, text) => (v === null ? '-' : text(v));
  $('result').hidden = false;
  $('live').hidden = true;
  $('r-good').textContent = `${r.good} of ${r.of}`;
  $('r-time').textContent = seconds(r.time);
  $('r-off').textContent = or(r.offMean, mm);
  $('r-angle').textContent = or(r.angleMean, (v) => `${v.toFixed(1)}°`);
  $('r-over').textContent = or(r.overWorst, share);
  $('r-drops').textContent = r.drops;
  $('r-bends').textContent = r.bends;
  $('r-chips').replaceChildren(...task.chips.map((c) => { const li = document.createElement('li'); li.textContent = `${c.id}, ${c.name}: ${state(c)}`; return li; }));
  say(r.good === r.of ? 'good' : 'note', `Finished. ${r.good} of ${r.of} chips are good, in ${Math.round(r.time)} seconds.`);
  $('answer').scrollIntoView({ block: 'nearest' });
}
$('finish').onclick = finish;

moveFingers();
await startLab({
  robot, tool, task, view,
  joints: ['shoulder_pan', 'shoulder_lift', 'elbow', 'wrist_1', 'wrist_2', 'wrist_3'],
  id: 'chips', from: [0.7, 0.22, 0.75],
  shapes: './lab/ur3e.glb',
  root: view.root,
  // Between the mat and the board, high up, the fingers closing from left and right.
  start: { place: new Vector3(0.335, 0.075, 0.03), turn: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(-1, 0, 0), new Vector3(0, -1, 0))) },
  views: { near: [[0.7, 0.235, 0.02], [0.33, 0.034, 0.012]], whole: [[1.35, 0.62, 0.72], [0.14, 0.17, 0]] },
  speeds: { move: 0.06, turn: 0.6, joint: 0.1, slow: 0.05 },
  slowJaw: 0.25,
  steer: { yaw: 'Left, right', pitch: 'Down, up', insertion: 'Nearer, away', wrist_yaw: 'Turn' },
  hand: 'Close, open gripper',
  how: { tool: 'You steer the fingertips. The computer works out all 6 joints and keeps the gripper upright.', single: 'Each pair of keys turns one joint of the arm. This is much harder.' },
  eye: {
    camera, wide: 400,
    aim(tip, turn, away) { // straight down on the fingertips, closer as they come down
      const height = Math.max(0, tip.y - task.floor(tip.x, tip.z));
      wide += (0.026 + 0.7 * Math.min(height, 0.05) + (task.held ? 0 : 0.006) - wide) * 0.12;
      Object.assign(camera, { left: -wide / 2, right: wide / 2, top: wide / 2.5, bottom: -wide / 2.5 });
      camera.updateProjectionMatrix();
      camera.position.copy(tip);
      camera.position.y += 0.2;
      camera.up.copy(away);
      camera.lookAt(tip);
      view.drawFingers(tip, turn);
    },
    show(on) { robot.root.visible = !on; view.fingers.visible = on; },
  },
  settle: (at, turn) => task.settle(at, turn),
  grip(speed, dt, at, turn) {
    if (speed) task.close(-speed * JAW * dt, at, turn); // the control for plus opens, as in surgery
    moveFingers();
  },
  locked: () => task.state === 'done',
  restart() {
    task.restart();
    moveFingers();
    $('result').hidden = true;
    $('live').hidden = false;
    say('note', 'Put the three chips from the blue mat on their gold pads. The time starts when you move.');
  },
  tick(dt, { place: at, turn, moving }) {
    task.carry(place.copy(at), turn);
    lastDown = task.chips.find((c) => c.falling) ?? lastDown;
    for (const event of task.update(dt, moving)) EVENTS[event]();
    view.update();
    $('time').textContent = seconds(task.time);
    const c = task.held;
    $('height').textContent = mm(1000 * Math.max(0, c ? task.under(c) : at.y - task.floor(at.x, at.z)), 1);
    $('height-of').textContent = c ? 'Height of the chip' : 'Height of the fingertips';
    $('open').textContent = mm(2000 * opening(task.turn).half, 1);
    task.chips.forEach((q) => { $(q.id).textContent = state(q); });
    $('finish').disabled = task.state !== 'running';
  },
});
