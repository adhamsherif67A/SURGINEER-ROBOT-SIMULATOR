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

/** Button numbers follow the browser's "standard" gamepad layout, which the PS4 controller uses. */
export function gamepadSpeeds(pad) {
  const button = (i) => pad.buttons[i]?.value ?? 0;
  return {
    yaw: stick(pad.axes[0]),
    pitch: -stick(pad.axes[1]),
    insertion: button(7) - button(6), // R2, L2
    roll: button(5) - button(4), // R1, L1
    wrist_pitch: -stick(pad.axes[3]),
    wrist_yaw: stick(pad.axes[2]),
    jaw: button(2) - button(0), // Square, Cross
  };
}

export function readSpeeds(held, pad) {
  const fromPad = pad ? gamepadSpeeds(pad) : {};
  const speeds = {};
  for (const [name, [minus, plus]] of Object.entries(KEYS)) {
    const fromKeys = held.has(plus) - held.has(minus);
    speeds[name] = Math.min(1, Math.max(-1, fromKeys + (fromPad[name] ?? 0)));
  }
  return speeds;
}
