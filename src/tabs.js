import { onPress } from './device.js';

const $ = (id) => document.getElementById(id);

/** The tabs of #intro. change(name) runs at every choice. Escape goes back to the overview. Returns a function that opens a tab. */
export function tabs(change) {
  const buttons = document.querySelectorAll('#intro [aria-controls]');
  const open = (name) => {
    for (const b of buttons) {
      b.setAttribute('aria-expanded', b.value === name);
      $(b.getAttribute('aria-controls')).hidden = b.value !== name;
    }
    document.querySelectorAll('#intro video').forEach((v) => v.pause());
    $('text').scrollTop = 0;
    change(name);
  };
  for (const b of buttons) b.onclick = () => open(b.value);
  $('intro').onkeydown = (e) => { if (e.key === 'Escape') open('overview'); };
  onPress((i) => { // a controller: Cross starts, left and right change the tab
    if ($('intro').hidden) return;
    if (i === 0 && !$('enter').hidden && !$('enter').disabled) $('enter').click();
    if (i !== 14 && i !== 15) return;
    const seen = [...document.querySelectorAll('#tabs button')].filter((b) => !b.hidden);
    const at = seen.findIndex((b) => b.getAttribute('aria-expanded') === 'true');
    seen.at((at + (i === 15 ? 1 : -1)) % seen.length).click();
  });
  return open;
}
