import { MathUtils, Vector3 } from 'three';
import { DRIVEN } from './robot-arm.js';
import { KEYS, readSpeeds } from './robot-input.js';

// Full speed of each control: radians or metres per second. Chosen for comfort, not taken from the real machine.
const SPEED = { yaw: 0.35, pitch: 0.35, insertion: 0.06, roll: 1.2, wrist_pitch: 1, wrist_yaw: 1, jaw: 1.2 };
const TIP_SPEED = 0.04;
const SLOW = 0.25;
const NAMES = { yaw: 'Yaw', pitch: 'Pitch', insertion: 'Insertion', roll: 'Roll', wrist_pitch: 'Wrist pitch', wrist_yaw: 'Wrist yaw', jaw: 'Jaws' };
const TIP_NAMES = { yaw: 'Tip left, right', pitch: 'Tip down, up', insertion: 'Tip nearer, deeper' };

export const held = new Set(); // keys that are down now
addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey) held.add(e.key.toLowerCase()); });
addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => held.clear()); // otherwise a key released outside the page keeps moving the arm

export const gamepad = () => navigator.getGamepads().find((p) => p?.mapping === 'standard') ?? null;

/** Drives one arm from the keyboard or gamepad and shows its joint values. */
export class ArmPanel {
  /** elements: joints (table body), hint, depth, error, joint and tip (mode buttons). camera steers tip control. */
  constructor(elements, camera) {
    this.elements = elements;
    this.camera = camera;
    this.rows = {};
    this.step = new Vector3();
    elements.joint.onclick = () => this.setTipMode(false);
    elements.tip.onclick = () => this.setTipMode(true);
  }

  setArm(arm) {
    this.arm = arm;
    this.setTipMode(this.tipMode ?? false);
  }

  setTipMode(on) {
    this.tipMode = on;
    this.elements.joint.setAttribute('aria-pressed', !on);
    this.elements.tip.setAttribute('aria-pressed', on);
    this.elements.hint.textContent = on
      ? 'You steer the tip as you see it on screen. The computer works out yaw, pitch and insertion.'
      : 'Each pair of keys moves one joint of the arm.';
    this.#drawRows();
  }

  #drawRows() {
    this.elements.joints.replaceChildren(...DRIVEN.filter((name) => this.arm.has(name)).map((name) => {
      const row = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = (this.tipMode && TIP_NAMES[name]) || NAMES[name];
      const keys = document.createElement('td');
      for (const key of KEYS[name]) {
        const cap = document.createElement('kbd');
        cap.textContent = key.toUpperCase();
        keys.append(cap, ' ');
      }
      const value = document.createElement('td');
      row.append(label, keys, value);
      this.rows[name] = { row, value };
      return row;
    }));
  }

  /** Moves the arm for one frame and refreshes the values. Returns whether it moved. */
  update(dt) {
    const pad = gamepad();
    const triangle = Boolean(pad?.buttons[3].pressed);
    const toggle = held.has('t');
    if ((triangle && !this.triangle) || (toggle && !this.toggle)) this.setTipMode(!this.tipMode);
    this.triangle = triangle;
    this.toggle = toggle;

    const { arm } = this;
    const speeds = readSpeeds(held, pad);
    const amount = dt * (held.has('shift') ? SLOW : 1);
    for (const name of DRIVEN) {
      if (!arm.has(name) || !speeds[name] || (this.tipMode && name in TIP_NAMES)) continue;
      arm.set(name, arm.get(name) + speeds[name] * SPEED[name] * amount);
    }
    this.step.set(speeds.yaw, speeds.pitch, -speeds.insertion);
    if (this.tipMode && this.step.lengthSq() > 0) {
      arm.moveTip(this.step.clampLength(0, 1).applyQuaternion(this.camera.quaternion).multiplyScalar(TIP_SPEED * amount));
    }
    this.#showValues(speeds);
    return Object.values(speeds).some(Boolean);
  }

  #showValues(speeds) {
    const { arm } = this;
    for (const [name, { row, value: cell }] of Object.entries(this.rows)) {
      if (!arm.has(name)) continue;
      const value = arm.get(name);
      const atLimit = arm.joints[name].limit.some((limit) => Math.abs(limit - value) < 1e-6);
      const amount = name === 'insertion' ? `${(value * 1000).toFixed(0)} mm` : `${MathUtils.radToDeg(value).toFixed(0)}°`;
      // In tip control the row names a tip direction, so say which joint the number belongs to.
      const text = this.tipMode && name in TIP_NAMES ? `${NAMES[name].toLowerCase()} ${amount}` : amount;
      cell.textContent = atLimit ? `${text}, limit` : text;
      row.className = `${speeds[name] ? 'active' : ''} ${atLimit ? 'limit' : ''}`;
    }
    this.elements.depth.textContent = `${(arm.tipDepth() * 1000).toFixed(0)} mm`;
    this.elements.error.textContent = `${(arm.remoteCentreError() * 1000).toFixed(2)} mm`;
  }
}
