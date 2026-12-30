import { remember } from './attempts.js';
import { Matrix4, Object3D, OrthographicCamera, Quaternion, Vector3 } from 'three';
import { GearTask, HOLDER, TIP } from './gear-task.js';
import { GearView } from './gear-view.js';
import { $, say, seconds, startLab, write } from './lab-page.js';
import { LabRobot } from './lab-robot.js';
import specs from './lab-robots.json';

const JAW = 0.018; // metres per second of each finger
const robot = new LabRobot('yumi', specs.yumi);
const task = new GearTask();
const view = new GearView(task);
const camera = new OrthographicCamera(-1, 1, 1, -1, 0.02, 0.6);
let wide = 0.05;
const mm = (v, n = 1) => `${v.toFixed(n)} mm`;

// Left and right as the learner sees them. For the robot, which looks at the learner, it is the other way round.
const arm = (s, side) => {
  const tool = new Object3D(); // the middle between the fingertips
  tool.position.z = TIP;
  robot.links[`gripper_${s}_base`].add(tool);
  const joints = [1, 2, 7, 3, 4, 5, 6].map((n) => `yumi_joint_${n}_${s}`); // from the shoulder to the hand
  const x = new Vector3(0, 0, -side);
  const z = new Vector3(0, -1, 0);
  return {
    tool, joints, fingers: `gripper_${s}_joint`, rest: joints.map((name) => robot.get(name)),
    start: { place: new Vector3(0.32, 0.09, side * 0.146), turn: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z)) },
  };
};
const arms = { left: arm('r', 1), right: arm('l', -1) };

const free = () => /* the hand that is not steered */ (task.active === 'left' ? 'right' : 'left');
const next = () => task.wheels.find((w) => !w.seated && w !== task.hand.held);
const upNext = () => { // what to do now
  const w = next();
  return w ? `Next: the ${w.name.toLowerCase()}, on the ${w.side} tray.` : '';
};
const EVENTS = {
  start: () => write('note', 'Time runs. Let one hand hold a steel tab of the holder. Take the first wheel with the other.'),
  grip: () => { const w = task.hand.held; say('note', `The ${w.name.toLowerCase()} is held. ${task.steady ? 'Bring it over its pin and lower it.' : `First hold the holder with the ${free()} hand.`}`); },
  hold: () => write('note', `This hand holds the holder. Press {H|Circle} to steer the ${free()} hand.`),
  free: () => write('note', 'The holder is free. Lift this hand out of the way.'),
  crooked: () => write('mistake', 'The fingers are not in line with the tab. Open them and turn the hand.'),
  slip: () => say('mistake', `The holder slipped away. Hold one of its tabs with the ${free()} hand first.`),
  miss: () => write('mistake', 'The wheel stands on top of the pin. Lift it a little and move it over the pin.'),
  on: () => write('good', 'The pin is in the hole. Lower the wheel.'),
  teeth: () => write('mistake', 'The teeth stand on each other. Turn the wheel a little with {J or L|the right stick} until it goes down.'),
  order: () => write('mistake', 'Another wheel is in the way. The order is first, second, third.'),
  seated: () => say('good', `The wheel is in place. ${upNext()}`),
  drop: () => say('mistake', 'The wheel fell. Bring it down before you let go.'),
  down: () => write('note', 'The wheel lies here. You can pick it up again.'),
  hands: () => write('mistake', 'The hands would touch. Move the other hand away first.'),
  holding: () => write('note', `This hand holds the holder and stays still. Open it, or press {H|Circle} to steer the ${free()} hand.`),
  done() {
    const r = task.result();
    $('r-last').textContent = remember(r);
    $('result').hidden = false;
    $('live').hidden = true;
    $('r-time').textContent = seconds(r.time);
    for (const name of ['misses', 'clashes', 'slips', 'drops', 'bumps']) $(`r-${name}`).textContent = r[name];
    say('good', `All three wheels are in place, in ${Math.round(r.time)} seconds. They turn together now. Move the hand away to see it.`);
    $('answer').scrollIntoView({ block: 'nearest' });
  },
};

const state = (w) => {
  if (w === task.hands.left.held || w === task.hands.right.held) return w.on ? 'on its pin' : 'in the hand';
  if (w.seated) return 'in place';
  return w.position.y < HOLDER.base ? `on the ${w.side} tray` : 'not in place';
};
const moveFingers = () => { for (const side of ['left', 'right']) robot.set(arms[side].fingers, task.hands[side].half); };

moveFingers();
await startLab({
  robot, arms, task, view,
  id: 'gears', from: [0.95, 0.2, 0.35],
  shapes: './lab/yumi.glb',
  root: view.root,
  views: { near: [[0.8, 0.25, 0.004], [0.31, 0.052, 0]], whole: [[1.75, 0.85, 0.75], [0.1, 0.27, 0]] },
  speeds: { move: 0.07, turn: 0.7, joint: 0.1, slow: 0.05 },
  slowJaw: 0.25,
  steer: { yaw: 'Left, right', pitch: 'Down, up', insertion: 'Nearer, away', wrist_yaw: 'Turn' },
  hand: 'Close, open hand',
  how: { tool: 'You steer the fingertips of one hand. The computer works out its 7 joints and keeps the hand upright.', single: 'Each pair of keys turns one joint of this arm. This is much harder.' },
  choose(side) { task.active = side; },
  eye: {
    camera, wide: 400,
    aim(tip, turn, away) { // straight down on the fingertips, closer as they come down
      this.last = [tip, turn];
      const done = task.state === 'done';
      const at = done ? new Vector3(task.plate.x, 0.02, task.plate.z) : tip; // at the end, the running train
      const w = task.hand.held;
      const over = w && Math.hypot(w.position.x - task.pin(w.i).x, w.position.z - task.pin(w.i).z) < 0.006;
      const height = Math.max(0, w ? task.below(w, w.position, w.angle).room : task.underTips(tip, turn, task.hand.half));
      wide += ((done ? 0.036 : (over ? 0.009 : 0.03) + 0.5 * Math.min(height, 0.05)) - wide) * 0.1;
      Object.assign(camera, { left: -wide / 2, right: wide / 2, top: wide / 2.5, bottom: -wide / 2.5 });
      camera.updateProjectionMatrix();
      camera.position.copy(at);
      camera.position.y += 0.2;
      camera.up.copy(away);
      camera.lookAt(at);
    },
    show(on) { robot.root.visible = !on; view.xray(on, ...this.last); },
  },
  settle: (place, turn) => task.settle(place, turn),
  grip(speed, dt, place, turn) {
    if (speed && (speed > 0 || task.state !== 'done')) task.close(-speed * JAW * dt, place, turn); // the control for plus opens, as in surgery
    moveFingers();
  },
  locked: () => false, // after the end the hands can still move away, to show the wheels
  restart() {
    task.restart();
    for (const [side, { start }] of Object.entries(arms)) Object.assign(task.hands[side], { place: start.place.clone(), turn: start.turn.clone() });
    moveFingers();
    $('result').hidden = true;
    $('live').hidden = false;
    say('note', 'Put the three wheels on their pins, the first wheel first. One hand must hold the holder while the other sets a wheel.');
  },
  tick(dt, { place, turn, moving }) {
    task.carry(place, turn);
    if (task.state === 'done') task.spin(task.wheels[0], task.wheels[0].angle + 0.05 * dt); // the finished train runs
    for (const event of task.update(dt, moving)) EVENTS[event]();
    view.update();
    const w = task.hand.held;
    $('time').textContent = seconds(task.time);
    $('height-of').textContent = w ? 'Height of the wheel' : 'Height of the fingertips';
    $('height').textContent = mm(1000 * Math.max(0, w ? task.below(w, w.position, w.angle).room : task.underTips(place, turn, task.hand.half)));
    $('beside').textContent = w ? mm(task.beside(), 2) : '-';
    $('steady').textContent = task.steady ? 'yes' : 'no';
    task.wheels.forEach((q) => { $(q.id).textContent = state(q); });
  },
});
