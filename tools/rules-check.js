// Tests firestore.rules. Not part of npm test: it needs Java 25, firebase-tools and @firebase/rules-unit-testing. Run it from the project folder while `firebase emulators:start --project demo-precineer` runs.
import { readFileSync } from 'node:fs';
import { assertFails as no, assertSucceeds as yes, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
const env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') } });
const [a, b, out] = [env.authenticatedContext('anna').firestore(), env.authenticatedContext('ben').firestore(), env.unauthenticatedContext().firestore()];
const good = { task: 'wire', version: 1, time: 61.5, date: '2026-12-30T05:00:00.000Z', touches: 1 };
const at = (db, who = 'anna', id = 'x') => doc(db, 'users', who, 'attempts', id);
const checks = {
  'own write': () => yes(setDoc(at(a), good)), 'own rewrite': () => yes(setDoc(at(a), good)), 'own read': () => yes(getDoc(at(a))), 'own list': () => yes(getDocs(collection(a, 'users', 'anna', 'attempts'))),
  'other read': () => no(getDoc(at(b))), 'other list': () => no(getDocs(collection(b, 'users', 'anna', 'attempts'))), 'other write': () => no(setDoc(at(b), good)), 'other delete': () => no(deleteDoc(at(b))),
  'signed-out read': () => no(getDoc(at(out))), 'signed-out write': () => no(setDoc(at(out), good)),
  'unknown task': () => no(setDoc(at(a), { ...good, task: 'x' })), 'time as text': () => no(setDoc(at(a), { ...good, time: '1' })), 'too many fields': () => no(setDoc(at(a), Object.assign({ ...good }, Object.fromEntries([...Array(20)].map((_, i) => [`k${i}`, 1]))))),
  'profile document': () => no(setDoc(doc(a, 'users', 'anna'), { name: 'x' })), 'elsewhere': () => no(setDoc(doc(a, 'other', 'x'), good)), 'own delete': () => yes(deleteDoc(at(a))),
};
let bad = 0;
for (const [name, run] of Object.entries(checks)) try { await run(); console.log('ok  ', name); } catch (e) { bad += 1; console.log('FAIL', name, e.message); }
await env.cleanup(); console.log(bad, 'failed'); process.exit(bad);
