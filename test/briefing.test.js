import assert from 'node:assert/strict';
import test from 'node:test';
import { INSTRUMENTS, INTRO, PARTS, REST } from '../src/briefing-text.js';
import specs from '../src/robot-joints.json' with { type: 'json' };

test('every labelled part exists on the robot, and every shape of the arm has a label', () => {
  const joints = [...specs.maryland, ...specs.setup];
  for (const part of PARTS) {
    for (const link of part.links) assert.ok(joints.some((j) => j.child === link), link);
    for (const [name, swing] of Object.entries(part.moves)) {
      const { limit: [low, high] } = specs.maryland.find((j) => j.name === name);
      const rest = REST[name] ?? 0;
      assert.ok(rest + swing < high && rest - swing > low, `${part.id} ${name} would hit its limit`);
    }
  }
  const labelled = new Set(PARTS.flatMap((p) => p.links));
  const reaches = (link) => labelled.has(link) || reaches(specs.maryland.find((j) => j.child === link)?.parent ?? assert.fail(link));
  for (const j of specs.maryland) if (j.visuals.some((v) => v.mesh)) assert.ok(reaches(j.child), j.child);
});

test('everything can be read both ways', () => {
  for (const item of [INTRO, ...PARTS, ...INSTRUMENTS]) assert.ok(item.medical && item.engineering && item.medical !== item.engineering);
});
