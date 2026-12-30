// Keeps the picture smooth on a slow graphics chip: first without the fine graphics, then with fewer pixels.
const TOO_SLOW = 22; // milliseconds a frame may take
const GOAL = 17;
const LEAST = 0.7; // pixels per point of the page. Below this, text in the room cannot be read
const KEY = 'pace';

export class Pace {
  #times = [];
  #sum = 0;
  #chosen = false;

  /** ratio: the sharpest picture to use. fine: the learner's setting. What was found on another page of this visit goes on here. */
  constructor(ratio, fine = true, store = globalThis.sessionStorage) {
    this.store = store;
    let found = null;
    try { found = JSON.parse(store.getItem(KEY)); } catch { /* storage is off or unreadable */ }
    this.ratio = Math.min(ratio, found?.ratio ?? ratio);
    this.fine = fine && (found?.fine ?? true);
  }

  /** The learner switched the fine graphics. This choice stays, and only the number of pixels goes down. */
  choose(fine) {
    this.fine = fine;
    this.#chosen = fine;
    this.#keep();
  }

  /** ms: how long the last frame took. True when fine or ratio has changed. */
  frame(ms) {
    this.#times.push(ms);
    this.#sum += ms;
    if (this.#sum < 600 || this.#times.length < 8) return false;
    const middle = this.#times.sort((a, b) => a - b)[this.#times.length >> 1]; // one slow frame says nothing
    this.#times = [];
    this.#sum = 0;
    return this.judge(middle);
  }

  /** ms: what one picture costs. The same answer as frame. */
  judge(ms) {
    if (ms <= TOO_SLOW) return false;
    if (this.fine && !this.#chosen) this.fine = false;
    else if (this.ratio > LEAST) this.ratio = Math.max(LEAST, this.ratio * Math.max(0.6, Math.sqrt(GOAL / ms)));
    else return false;
    this.#keep();
    return true;
  }

  #keep() {
    try { this.store.setItem(KEY, JSON.stringify({ fine: this.fine, ratio: this.ratio })); } catch { /* storage is off */ }
  }
}

/** Says so when the graphics chip drops the page. Its picture does not come back by itself. */
export function watchGraphics(canvas) {
  canvas.addEventListener('webglcontextlost', () => {
    const line = Object.assign(document.createElement('p'), { className: 'prompt', textContent: 'The graphics of this page stopped. ' });
    line.setAttribute('role', 'alert');
    line.append(Object.assign(document.createElement('button'), { type: 'button', textContent: 'Reload the page', onclick: () => location.reload() }));
    document.body.append(line);
  });
}
