// All sounds are made here from tones and noise. No recordings. How things sound is ours, not copied from a real device.
const HEART = 60 / 72; // seconds. The same as on the patient monitor in room-screens.js
const PEAK = 0.3; // place of the tall wave in one heartbeat, there too
const BREATH = 5;
const STEP = 0.72; // metres walked for one footstep
const LOUD = 0.7;

export class Sound {
  on = true;
  #walked = 0;
  #beat = 0;
  #breath = 0;

  /** Browsers allow sound only after a click, so this waits for one. context: for tests. */
  start(context = new AudioContext()) {
    if (this.context) return;
    const c = this.context = context;
    this.out = c.createGain();
    this.out.gain.value = this.on ? LOUD : 0;
    const limit = c.createDynamicsCompressor(); // several sounds at once stay below clipping
    limit.threshold.value = -12;
    limit.ratio.value = 12;
    this.out.connect(limit).connect(c.destination);
    this.hiss = c.createBuffer(1, 2 * c.sampleRate, c.sampleRate);
    const data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;

    this.air = this.#noise('lowpass', 260, 0.5); // the room's ventilation
    this.air.gain.value = 0.05;
    this.sizzle = this.#noise('highpass', 2600, 0.4);
    this.motor = this.#hum('sawtooth', 92, 420); // the robot's joints
    this.whine = this.#hum('triangle', 610, 1200);
    this.tone = this.#hum('square', 440, 1100); // the generator's tone while current flows
  }

  #level() { const g = this.context.createGain(); g.gain.value = 0; return g; }

  #filter(type, frequency, q = 0.7) {
    const f = this.context.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return f;
  }

  /** Endless noise with its own level, silent at first. */
  #noise(type, frequency, q) {
    const from = this.context.createBufferSource();
    from.buffer = this.hiss;
    from.loop = true;
    const level = this.#level();
    from.connect(this.#filter(type, frequency, q)).connect(level).connect(this.out);
    from.start();
    return level;
  }

  #hum(type, frequency, dull) {
    const from = this.context.createOscillator();
    from.type = type;
    from.frequency.value = frequency;
    const level = this.#level();
    from.connect(this.#filter('lowpass', dull)).connect(level).connect(this.out);
    from.start();
    return level;
  }

  /** One short sound that swells for `rise` seconds and dies away. */
  #once(source, at, seconds, loud, rise = 0.005, filter = null) {
    const level = this.#level();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(loud, at + rise);
    level.gain.exponentialRampToValueAtTime(loud / 1000, at + seconds);
    (filter ? source.connect(filter) : source).connect(level).connect(this.out);
    source.start(at);
    source.stop(at + seconds + 0.02);
  }

  #note(frequency, delay, seconds, loud, type = 'sine') {
    const tone = this.context.createOscillator();
    tone.type = type;
    tone.frequency.value = frequency;
    this.#once(tone, this.context.currentTime + delay, seconds, loud);
  }

  #puff(type, frequency, delay, seconds, loud, rise) {
    const from = this.context.createBufferSource();
    from.buffer = this.hiss;
    from.loop = true;
    this.#once(from, this.context.currentTime + delay, seconds, loud, rise, this.#filter(type, frequency));
  }

  /** The sound of an answer: { good, mistake, critical }. Notes are silent. */
  static ANSWERS = {
    good: [[659, 0, 0.35, 0.1], [988, 0.09, 0.5, 0.09]],
    mistake: [[330, 0, 0.3, 0.13, 'triangle'], [247, 0.16, 0.45, 0.13, 'triangle']],
    critical: [[233, 0, 0.28, 0.2, 'triangle'], [233, 0.3, 0.28, 0.2, 'triangle'], [175, 0.6, 0.9, 0.22, 'triangle']],
  };

  static EFFECTS = {
    tool: (s) => s.#puff('bandpass', 2400, 0, 0.05, 0.12), // a tool is picked up
    cut: (s) => s.#puff('bandpass', 1500, 0, 0.28, 0.12, 0.1),
    layer: (s) => s.#puff('lowpass', 700, 0, 0.3, 0.2, 0.08),
    port: (s) => { s.#note(120, 0, 0.18, 0.3); s.#puff('highpass', 2500, 0.12, 0.5, 0.05); },
    gas: (s) => s.#puff('highpass', 3200, 0, 4.2, 0.09, 1.2),
    motor: (s) => { s.#run = Math.max(s.#run, 2.4); },
    dock: (s) => { s.#run = 5; },
    grip: (s) => { s.#note(1900, 0, 0.03, 0.07, 'square'); s.#note(1300, 0.03, 0.04, 0.06, 'square'); },
    bite: (s) => s.#puff('lowpass', 900, 0, 0.16, 0.22, 0.02),
    picture: (s) => { s.#puff('bandpass', 3000, 0, 0.05, 0.2); s.#puff('bandpass', 1800, 0.09, 0.07, 0.2); },
  };
  #run = 0; // seconds a motor goes on by itself

  answer(kind) { if (this.context) for (const n of Sound.ANSWERS[kind] ?? []) this.#note(...n); }

  play(name) { if (this.context) Sound.EFFECTS[name](this); }

  /** Every frame. now: the time the screens are drawn with. walked: metres in this frame. moving: the robot moves. current, burning: the current is on, and it meets tissue. patient: there is one, with a heartbeat and breath. */
  update(dt, now, { walked = 0, moving = false, current = false, burning = false, patient = true } = {}) {
    const { context: c } = this;
    if (!c) return;
    const t = c.currentTime;
    this.#run = Math.max(0, this.#run - dt);
    const go = moving || this.#run > 0;
    const to = (level, value, quick) => level.gain.setTargetAtTime(value, t, quick);
    to(this.motor, go ? 0.045 : 0, 0.07);
    to(this.whine, go ? 0.012 : 0, 0.05);
    to(this.tone, current ? 0.035 : 0, 0.012);
    to(this.sizzle, burning ? 0.03 + 0.09 * Math.random() ** 2 : 0, 0.015); // it crackles

    this.#walked += walked;
    if (this.#walked > STEP) { this.#walked = 0; this.#puff('lowpass', 240, 0, 0.13, 0.5, 0.008); this.#puff('bandpass', 1700, 0.015, 0.05, 0.03); }

    if (!patient) return;
    // Heartbeat and breath are planned a little ahead, so they stay even when pictures come slowly.
    const heart = Math.floor((now + 0.25) / HEART - PEAK);
    if (heart !== this.#beat) {
      this.#beat = heart;
      const wait = (heart + PEAK) * HEART - now;
      if (wait >= 0) this.#note(920, wait, 0.1, 0.035);
    }
    const breath = Math.floor((now + 0.25) / BREATH);
    if (breath !== this.#breath) {
      this.#breath = breath;
      const wait = breath * BREATH - now + 0.3;
      this.#puff('bandpass', 480, Math.max(0, wait), 1.9, 0.05, 0.9);
    }
  }

  set(on) {
    this.on = on;
    if (this.context) this.out.gain.setTargetAtTime(on ? LOUD : 0, this.context.currentTime, 0.03);
  }
}

export const sound = new Sound();
