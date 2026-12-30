// Reads the guidance aloud with the browser's own voices. No recordings, and nothing to download.
const SAY = [
  [/\s*\([^)]*\)/g, ''], // key names in brackets are for the eye
  [/\bmmHg\b/g, 'millimetres of mercury'],
  [/\bcm\b/g, 'centimetres'],
  [/Rouviere's/g, 'Roo-vee-airs'],
];
const URGENT = ['critical', 'mistake'];
const AGAIN = 6000; // milliseconds before the same words are read again

export const forSpeech = (text) => SAY.reduce((t, [from, to]) => t.replace(from, to), text);

/** A voice in English, first one that works without the internet. */
export const pickVoice = (voices) => voices.filter((v) => /^en\b/i.test(v.lang)).sort((a, b) => b.localService - a.localService || b.default - a.default)[0] ?? null;

export class Voice {
  on = true;
  ready = false; // says nothing on the first screen
  #now = null; // what is being read
  #next = null;
  #last = { text: '', at: -Infinity };

  /** synth, Utterance: the browser's. clock: milliseconds. */
  constructor(synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance, clock = () => performance.now()) {
    Object.assign(this, { synth, Utterance, clock });
  }

  get possible() { return Boolean(this.synth && pickVoice(this.synth.getVoices())); }

  /** A new message replaces the one being read, but a note waits until an injury or mistake has been read. */
  say(kind, text) {
    if (!this.on || !this.ready || !this.possible) return;
    const at = this.clock();
    if (text === this.#last.text && at - this.#last.at < AGAIN) return;
    this.#last = { text, at };
    if (this.#now && URGENT.includes(this.#now.kind) && !URGENT.includes(kind)) { this.#next = { kind, text }; return; }
    this.#next = null;
    this.#read({ kind, text });
  }

  #read(message) {
    this.synth.cancel();
    const words = new this.Utterance(forSpeech(message.text));
    words.voice = pickVoice(this.synth.getVoices());
    words.lang = words.voice.lang;
    this.#now = message;
    words.onend = words.onerror = () => {
      if (this.#now !== message) return; // something newer took over
      this.#now = null;
      const next = this.#next;
      this.#next = null;
      if (next) this.#read(next);
    };
    this.synth.speak(words);
  }

  stop() {
    this.#now = this.#next = null;
    this.synth?.cancel();
  }

  set(on) {
    this.on = on;
    if (!on) this.stop();
  }
}

export const voice = new Voice();
