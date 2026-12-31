// The pages without a robot, with a controller: the menu, the results and the credits.
import { onPress, showBinds, step } from './device.js';

if (location.protocol === 'app:') document.querySelector('.program')?.remove(); // already in the Windows program
const back = document.querySelector('a.back');
showBinds(back ? [[[], 'D-pad ↕', 'Scroll'], [[], '○', 'Back']] : [[[], 'D-pad', 'Choose'], [[], '✕', 'Open']]);
onPress((i) => {
  if (back) {
    if (i === 1) back.click();
    if (i === 12 || i === 13) scrollBy({ top: (i === 13 ? 0.6 : -0.6) * innerHeight, behavior: 'smooth' });
    return;
  }
  if (!document.activeElement.closest('a')) document.querySelector('.field').focus(); // the first press only shows where you are
  else if (i >= 12 && i <= 15) step(document.body, i % 2 ? 1 : -1, i < 14, 'a');
  else if (i === 0) document.activeElement.closest('a').click();
});
