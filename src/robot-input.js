// Reads the keyboard and a gamepad as one speed per control, from -1 to 1.

/** The key of a keyboard event as a small Latin letter or a digit, also with a keyboard of another alphabet. */
export function keyOf({ key, code = '' }) {
  if (/^Digit\d$/.test(code)) return code[5];
  return /^Key[A-Z]$/.test(code) && !/^[a-z]$/i.test(key) ? code[3].toLowerCase() : key.toLowerCase();
}

/** control: [key for minus, key for plus] */
export const KEYS = {
  yaw: ['a', 'd'],
  pitch: ['s', 'w'],
  insertion: ['q', 'e'],
  roll: ['z', 'x'],
  wrist_pitch: ['k', 'i'],
  wrist_yaw: ['j', 'l'],
  jaw: ['o', 'p'],
};

const DEAD_ZONE = 0.12; // worn sticks do not rest at exactly zero
const stick = (v = 0) => (Math.abs(v) < DEAD_ZONE ? 0 : (v - Math.sign(v) * DEAD_ZONE) / (1 - DEAD_ZONE));
const soft = (v) => v * Math.abs(v); // a small push of the stick is a fine movement

/** A worn trigger never comes back to 0 exactly, and that must not open the jaws. */
export const trigger = (pad, i) => stick(pad.buttons[i]?.value ?? 0);

/** The same controls on a controller, for the screen. The second name stays empty where one stick does both. */
export const PAD = {
  yaw: ['L stick ↔', ''],
  pitch: ['L stick ↕', ''],
  insertion: ['R stick ↕', ''],
  wrist_yaw: ['R stick ↔', ''],
  roll: ['R1 + R stick ↔', ''],
  wrist_pitch: ['R1 + R stick ↕', ''],
  jaw: ['R2', 'L2'],
};

/**
 * Button numbers follow the browser's "standard" gamepad layout, which the PS4 controller uses.
 * The left stick moves as seen on the screen, the right stick goes nearer or away and turns. R1 gives it its second job. R2 closes, L2 opens.
 */
export function gamepadSpeeds(pad) {
  const button = (i) => pad.buttons[i]?.value ?? 0;
  const [x, y, second] = [soft(stick(pad.axes[2])), -soft(stick(pad.axes[3])) || 0, button(5) > 0.5];
  return {
    yaw: soft(stick(pad.axes[0])),
    pitch: -soft(stick(pad.axes[1])) || 0,
    insertion: second ? 0 : y,
    roll: second ? x : 0,
    wrist_pitch: second ? y : 0,
    wrist_yaw: second ? 0 : x,
    jaw: trigger(pad, 6) - trigger(pad, 7),
  };
}
/** Shift, or L1. */
export const slowly = (held, pad) => held.has('shift') || Boolean(pad?.buttons[4]?.pressed);

export function readSpeeds(held, pad) {
  const fromPad = pad ? gamepadSpeeds(pad) : {};
  const speeds = {};
  for (const [name, [minus, plus]] of Object.entries(KEYS)) {
    const fromKeys = held.has(plus) - held.has(minus);
    speeds[name] = Math.min(1, Math.max(-1, fromKeys + (fromPad[name] ?? 0)));
  }
  return speeds;
}
