// The briefing of a level without the simulator: no 3D, so nothing large is loaded.
import { lastLine } from './attempts.js';
import { INSTRUMENTS, INTRO, PARTS } from './briefing-text.js';
import { LAB_PARTS } from './lab-parts.js';
import { tabs } from './tabs.js';

const $ = (id) => document.getElementById(id);
const { level } = document.body.dataset;
const list = (items, say) => items.flatMap((item) => [Object.assign(document.createElement('dt'), { textContent: item.name }), Object.assign(document.createElement('dd'), { textContent: say(item) })]);

document.body.classList.add('phone');
$('view').classList.add('lit');
document.querySelector('#tabs [value=controls]').hidden = true;
$('last-attempt').textContent = lastLine(level);
const parts = document.createElement('dl');
$('part-text').after(parts);
const open = tabs(() => {});
open('overview');

if (level === 'surgery') {
  const read = (reading) => {
    for (const b of document.querySelectorAll('#reading button')) { b.setAttribute('aria-pressed', b.value === reading); b.onclick = () => read(b.value); }
    $('about').textContent = INTRO[reading];
    $('instruments').replaceChildren(...list(INSTRUMENTS, (i) => i[reading]));
    parts.replaceChildren(...list(PARTS, (p) => p[reading]));
  };
  $('part-name').textContent = 'The arm, part by part';
  read('medical');
} else parts.append(...list(LAB_PARTS[level], (p) => p.text));

$('progress').hidden = true;
$('status').textContent = 'To play it, open this page on a computer with a mouse and keyboard, or a PS4 controller.';
$('enter').textContent = 'Watch the demo';
$('enter').hidden = false;
$('enter').onclick = () => { open('guide'); document.querySelector('#tab-guide video').play().catch(() => {}); };
