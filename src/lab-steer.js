// How speeds move a tool, for the page and for the training of the AI. So the AI learns with exactly what the learner steers.
import { Quaternion, Vector3 } from 'three';

const EASE = 0.09; // seconds to reach full speed
const UP = new Vector3(0, 1, 0);
const [step, spin] = [new Vector3(), new Quaternion()];

/** The speed of a control one moment later, on its way to the wish. */
export function ease(now, wish, dt) {
  const next = now + (wish - now) * Math.min(1, dt / EASE);
  return Math.abs(next) < 0.0005 ? 0 : next;
}

/** In how many small steps a frame is cut: half a millimetre at most, so the tool cannot jump over something thin. */
export const partsOf = (dt, fastest, move) => Math.max(1, Math.ceil(dt * fastest * move / 0.0005));

/** Moves place and turn by one small step. v(name): speed of a control, -1 to 1. right, near: directions in the room, as seen on the screen. */
export function moveTool(place, turn, v, { move, turn: turning }, dt, right, near) {
  place.addScaledVector(step.set(0, 0, 0).addScaledVector(right, v('yaw')).addScaledVector(UP, v('pitch')).addScaledVector(near, -v('insertion')).clampLength(0, 1), move * dt);
  for (const [axis, value] of [[UP, -v('wrist_yaw')], [near, v('wrist_pitch')], [right, v('roll')]]) if (value) turn.premultiply(spin.setFromAxisAngle(axis, value * turning * dt));
}
