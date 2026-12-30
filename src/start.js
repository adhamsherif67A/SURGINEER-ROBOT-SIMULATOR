// Opens a level: the simulator, or on a phone only what can be read and watched there.
import { phone } from './phone.js';

const LEVELS = {
  surgery: () => import('./theatre-page.js'),
  wire: () => import('./wire-page.js'),
  chips: () => import('./chip-page.js'),
  gears: () => import('./gear-page.js'),
};
if (phone(globalThis)) import('./phone-page.js'); else LEVELS[document.body.dataset.level]();
