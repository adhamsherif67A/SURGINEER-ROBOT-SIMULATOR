import { remember } from './attempts.js';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { $, say, seconds, startLab, write } from './lab-page.js';
import { LabRobot } from './lab-robot.js';
import specs from './lab-robots.json';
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

function finish() {
  const r = task.result();
  $('r-last').textContent = remember(r);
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

startLab({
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
  restart() {
    task.restart();
    view.showMarks([]);
    $('result').hidden = true;
    $('live').hidden = false;
    say('note', 'Move the ring to the right, off the black sleeve. The time starts there. Do not touch the copper.');
  },
  tick(dt, { place, turn, m }) {
    m ??= task.measure(place, wayOf(turn));
    const wasTouching = task.touching;
    const event = task.update(dt, m);
    if (wasTouching && !task.touching && !event) write('note', 'Free again. Follow the wire to the other end.');
    if (event === 'start') say('note', 'Time runs. Follow the wire to the black sleeve at the other end.');
    if (event === 'touch') { view.showMarks(task.marks); write('mistake', 'Touch. Move the ring off the wire, then go on.'); }
    if (event === 'done') finish();
    view.update(task.touching);
    $('touches').textContent = task.touches;
    $('time').textContent = seconds(task.time);
    $('off').textContent = m.s === null ? '-' : mm(1000 * m.off);
    $('along').textContent = `${Math.round(100 * Math.max(0, task.farthest) / task.wire.length)} %`;
    return { current: task.touching, burning: task.touching };
  },
});
