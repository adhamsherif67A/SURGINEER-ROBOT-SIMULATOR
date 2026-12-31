// Notices whether the learner uses the keyboard or a controller, and names the keys or buttons to match.
// Any element with data-pad shows its own text for the keyboard, and data-pad for a controller. An empty data-pad hides it.

/** The first controller with the layout that a PS4 controller has. */
export const gamepad = () => globalThis.navigator?.getGamepads?.().find((p) => p?.mapping === 'standard') ?? null;

const TILTED = 0.4; // a stick this far out is a hand, not a worn stick
/** True when somebody holds a button down or moves a stick. */
export const busy = (pad) => pad.buttons.some((b) => b.pressed) || pad.axes.some((v) => Math.abs(v) > TILTED);

const KEPT = 'input'; // so that the next page starts with the right names
let device = 'keys';
function name(element) {
  element.dataset.key ??= element.textContent;
  element.textContent = device === 'pad' ? element.dataset.pad : element.dataset.key;
}
export function nameAll(root = document) { for (const element of root.querySelectorAll('[data-pad]')) name(element); }
function use(now) {
  if (now === device) return;
  device = now;
  try { sessionStorage.setItem(KEPT, now); } catch { /* storage is off: the next page starts with the keyboard */ }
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

/** The keys on the screen while working. list: [keys, buttons, what they do], keys as a list. alert: a state that is easy to overlook. */
export function showBinds(list, alert = '') {
  const strip = document.getElementById('binds') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'binds' }));
  strip.replaceChildren(...list.map(([keys, pad, does]) => {
    const item = document.createElement('span');
    item.append(...keys.map((key, i) => either('kbd', key, i ? '' : pad)), does);
    if (!keys.length) { item.className = 'pad-only'; item.prepend(Object.assign(document.createElement('kbd'), { textContent: pad })); }
    return item;
  }));
  if (alert) strip.prepend(Object.assign(document.createElement('span'), { className: 'alert', textContent: alert }));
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
  try { if (sessionStorage.getItem(KEPT) === 'pad') use('pad'); } catch { /* storage is off */ }
  for (const event of ['keydown', 'pointerdown']) addEventListener(event, () => use('keys'), true);
  addEventListener('gamepaddisconnected', () => use('keys'));
  look();
}

/** The place in the nearest row above (by -1) or below (by 1), as close as possible to the same column. boxes: { left, top, bottom }. */
export function rowStep(boxes, at, by) {
  const from = boxes[at];
  const away = (b) => (by > 0 ? b.top - from.bottom : from.top - b.bottom);
  const there = boxes.map((b, i) => ({ i, away: away(b), aside: Math.abs(b.left - from.left) })).filter((b) => b.away > -4);
  if (!there.length) return by > 0 ? 0 : boxes.length - 1;
  const nearest = Math.min(...there.map((b) => b.away));
  return there.filter((b) => b.away < nearest + 4).sort((a, b) => a.aside - b.aside)[0].i;
}

let last = null; // the button that had the focus, so that the D-pad goes on from there
globalThis.document?.addEventListener('focusin', (e) => { if (e.target.matches('button, summary, a')) last = e.target; });

/** The next or previous button of a panel gets the focus. rows: a whole row up or down. what: which elements count. Returns it. */
export function step(panel, by, rows = false, what = 'button:not(.back, :disabled), summary, a.back') {
  const buttons = [...panel.querySelectorAll(what)].filter((b) => b.offsetParent);
  const at = buttons.indexOf(last);
  const next = at < 0 ? buttons.at(by > 0 ? 0 : -1) : rows ? buttons[rowStep(buttons.map((b) => b.getBoundingClientRect()), at, by)] : buttons.at((at + by) % buttons.length);
  next?.focus();
  return next;
}
