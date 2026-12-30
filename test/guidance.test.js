import assert from 'node:assert/strict';
import test from 'node:test';
import { Access } from '../src/access.js';
import { Dissection } from '../src/dissection.js';
import { Exposure } from '../src/exposure.js';
import { askHint } from '../src/phase-panel.js';
import { Voice, forSpeech, pickVoice } from '../src/voice.js';

const local = { lang: 'en-US', localService: true, default: false };
function setup() {
  const read = [];
  const synth = { getVoices: () => [local], cancel() {}, speak: (u) => read.push(u) };
  const time = { now: 0 };
  const v = new Voice(synth, function Words(text) { this.text = text; }, () => time.now);
  v.ready = true;
  return { v, read, time };
}

test('key names are not read, units are', () => {
  assert.equal(forSpeech('Take the hook (2). Give a short burst (F).'), 'Take the hook. Give a short burst.');
  assert.equal(forSpeech('Fill to 12 mmHg, cut 2 cm.'), 'Fill to 12 millimetres of mercury, cut 2 centimetres.');
});

test('an English voice on this computer comes first', () => {
  const online = { lang: 'en-GB', localService: false, default: true };
  assert.equal(pickVoice([{ lang: 'de-DE', localService: true, default: true }, online, local]), local);
  assert.equal(pickVoice([online]), online);
  assert.equal(pickVoice([]), null);
});

test('a note waits for an injury, an injury does not wait', () => {
  const { v, read } = setup();
  v.say('note', 'one');
  v.say('critical', 'injury');
  assert.deepEqual(read.map((u) => u.text), ['one', 'injury']);
  read[0].onend(); // the browser ends the old one late
  v.say('note', 'old');
  v.say('note', 'new');
  assert.equal(read.length, 2);
  read[1].onend();
  assert.deepEqual(read.map((u) => u.text), ['one', 'injury', 'new']);
});

test('it does not repeat itself at once, and is silent when off or on the first screen', () => {
  const { v, read, time } = setup();
  v.say('note', 'one');
  v.say('note', 'one');
  time.now = 7000;
  v.say('note', 'one');
  assert.equal(read.length, 2);
  v.set(false);
  v.say('note', 'two');
  v.set(true);
  v.ready = false;
  v.say('note', 'three');
  assert.equal(read.length, 2);
});

test('hints: words first, then the place, and each is written down', () => {
  for (const rules of [new Access(), new Exposure(), new Dissection()]) {
    assert.equal(askHint(rules).show, false);
    assert.equal(askHint(rules).show, true);
    assert.equal(askHint(rules, 'It bleeds.').show, false, 'other words start again');
    assert.equal(rules.hints.length, 3);
    assert.equal(rules.hints[0].step, rules.next.id);
  }
});
