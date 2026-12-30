// The buttons and keys for sound (M) and voice (V). The page needs buttons with the ids sound and voice.
import { keyOf } from './robot-input.js';
import { sound } from './sound.js';
import { voice } from './voice.js';

const $ = (id) => document.getElementById(id);
const AUDIO = { sound, voice };
/** Turns the sound or the voice on or off, and remembers it on this computer. */
function setAudio(name, on, keep = true) {
  AUDIO[name].set(on);
  $(name).setAttribute('aria-pressed', on);
  if (keep) try { localStorage.setItem(name, on); } catch { /* storage is off: the choice lasts until the page is closed */ }
}
for (const name of Object.keys(AUDIO)) {
  $(name).onclick = () => setAudio(name, !AUDIO[name].on);
  let stored = null;
  try { stored = localStorage.getItem(name); } catch { /* storage is off */ }
  setAudio(name, stored !== 'false', false);
}
const findVoice = () => {
  $('voice').disabled = !voice.possible;
  $('voice').textContent = voice.possible ? 'Voice (V)' : 'No voice here';
  $('voice').title = voice.possible ? '' : 'This browser has no English voice.';
};
findVoice();
voice.synth?.addEventListener?.('voiceschanged', findVoice); // browsers find their voices a little later
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { voice.stop(); sound.context?.suspend(); } else sound.context?.resume();
});
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (keyOf(e) === 'm') setAudio('sound', !sound.on);
  if (keyOf(e) === 'v') setAudio('voice', !voice.on);
});
