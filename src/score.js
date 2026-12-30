// The result of one surgery case. No 3D here. The pass rule is our design, not a validated standard; the three criteria are the published ones of the critical view of safety.
import { STEPS as ACCESS } from './access.js';
import { STEPS as DISSECTION } from './dissection.js';
import { STEPS as EXPOSURE } from './exposure.js';

/** Raise this when a rule or a measurement changes, here or in a phase, so old results are not compared with new ones. */
export const VERSION = 1;
export const LIMIT = 20 * 60; // seconds, from the first movement. Ours

const PHASES = [['access', 'Access', ACCESS], ['exposure', 'Exposure', EXPOSURE], ['dissection', 'Critical view of safety', DISSECTION]];

/** rules: { access, exposure, dissection }. skipped: the names of skipped phases. time: seconds. */
export function scoreCase(rules, skipped, time) {
  const phases = PHASES.map(([id, name, steps]) => {
    const { done, mistakes, hints } = rules[id];
    const skip = skipped.includes(id);
    return {
      id, name, skipped: skip, steps: skip ? 0 : steps.filter((s) => done[s.id]).length, of: steps.length,
      mistakes: mistakes.length, critical: mistakes.filter((m) => m.critical).length, hints: hints.length,
    };
  });
  const { done, confirmed } = rules.dissection;
  const critical = phases.reduce((sum, p) => sum + p.critical, 0);
  return {
    task: 'surgery', version: VERSION, time, phases, critical, confirmed,
    view: { triangle: done.cleared && done.window, lowerThird: done.freed, twoStructures: done.checked },
    passed: confirmed && critical === 0 && time <= LIMIT,
  };
}

/** Why a case was not passed, in words. Empty when it was. */
export function reasons({ confirmed, critical, time }) {
  return [
    !confirmed && 'The critical view of safety was not confirmed.',
    critical > 0 && `There ${critical === 1 ? 'was 1 critical injury' : `were ${critical} critical injuries`}.`,
    time > LIMIT && `The case took longer than ${LIMIT / 60} minutes.`,
  ].filter(Boolean);
}
