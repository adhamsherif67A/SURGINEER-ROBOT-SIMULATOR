// Notices whether the learner uses the keyboard or a controller, and names the keys or buttons to match.
// Any element with data-pad shows its own text for the keyboard, and data-pad for a controller. An empty data-pad hides it.

/** The first controller with the layout that a PS4 controller has. */
export const gamepad = () => globalThis.navigator?.getGamepads?.().find((p) => p?.mapping === 'standard') ?? null;

const TILTED = 0.4; // a stick this far out is a hand, not a worn stick
/** True when somebody holds a button down or moves a stick. */
export const busy = (pad) => pad.buttons.some((b) => b.pressed) || pad.axes.some((v) => Math.abs(v) > TILTED);

let device = 'keys';
function name(element) {
  element.dataset.key ??= element.textContent;
  element.textContent = device === 'pad' ? element.dataset.pad : element.dataset.key;
}
export function nameAll(root = document) { for (const element of root.querySelectorAll('[data-pad]')) name(element); }
function use(now) {
  if (now === device) return;
  device = now;
  document.body.dataset.input = now;
  nameAll();
}

/** An element that changes with the device. */
export function either(tag, key, pad) {
  const element = Object.assign(document.createElement(tag), { textContent: key });
  element.dataset.pad = pad;
  name(element);
  return element;
}

/** Splits 'Press {E|Cross}.' into plain texts and pairs of keyboard and controller. */
export const split = (text) => text.split(/\{([^{}]*\|[^{}]*)\}/).map((part, i) => (i % 2 ? part.split('|') : part)).filter((part) => part !== '');
/** Writes such a text into an element. */
export function write(element, text) { element.replaceChildren(...split(text).map((part) => (typeof part === 'string' ? part : either('span', ...part)))); }

/** The keys on the screen while working. list: [keys, buttons, what they do], keys as a list. */
export function showBinds(list) {
  const strip = document.getElementById('binds') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'binds' }));
  strip.replaceChildren(...list.map(([keys, pad, does]) => {
    const item = document.createElement('span');
    item.append(...keys.map((key, i) => either('kbd', key, i ? '' : pad)), does);
    if (!keys.length) { item.className = 'pad-only'; item.prepend(Object.assign(document.createElement('kbd'), { textContent: pad })); }
    return item;
  }));
}

const listeners = [];
/** change(i): button i of the controller went down. */
export function onPress(change) { listeners.push(change); }

const down = [];
function look() {
  const pad = gamepad();
  if (pad && busy(pad)) use('pad');
  pad?.buttons.forEach((b, i) => {
    const fresh = b.pressed && !down[i];
    down[i] = b.pressed;
    if (fresh) for (const change of listeners) change(i);
  });
  requestAnimationFrame(look);
}
if (globalThis.document) {
  document.body.dataset.input = device;
  for (const event of ['keydown', 'pointerdown']) addEventListener(event, () => use('keys'), true);
  addEventListener('gamepaddisconnected', () => use('keys'));
  look();
}

/** The next or previous button of a panel gets the focus. Returns it. */
export function step(panel, by) {
  const buttons = [...panel.querySelectorAll('button:not(.back, :disabled), summary')].filter((b) => b.offsetParent);
  const at = buttons.indexOf(document.activeElement);
  const next = buttons.at(at < 0 ? (by > 0 ? 0 : -1) : (at + by) % buttons.length);
  next?.focus();
  return next;
}
