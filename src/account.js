// Accounts: Google sign-in, and the results of a signed-in person in Firestore. Only pages that need it load this file.
import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, connectAuthEmulator, deleteUser, getAuth, reauthenticateWithPopup, signInWithPopup, signOut } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getDocs, getFirestore, limit, orderBy, query, writeBatch } from 'firebase/firestore/lite';
import { KEEP, attempts, leave, signedIn, store } from './attempts.js';
import config, { EMULATOR } from './firebase-config.js';

const app = initializeApp(config);
const auth = getAuth(app);
const db = getFirestore(app);
if (EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

const listOf = (user) => collection(db, 'users', user.uid, 'attempts');
const idOf = (r) => `${r.date}-${r.task}`; // the same result twice is one document
const newest = (user) => getDocs(query(listOf(user), orderBy('date', 'desc'), limit(KEEP)));

/** The person who is signed in, or null. */
export async function person() {
  await auth.authStateReady();
  return auth.currentUser;
}

/** Call it from a click, or the browser blocks the window. */
export const signIn = async () => (await signInWithPopup(auth, new GoogleAuthProvider())).user;

/** Sends what is new here and fetches the rest. Without a connection it throws, and the results wait in the browser. */
export async function sync() {
  const user = await person();
  if (!user) { if (signedIn()) leave(); return; } // the session ended elsewhere
  const fresh = attempts().filter((r) => !r.sent);
  if (fresh.length) {
    const batch = writeBatch(db);
    for (const r of fresh) batch.set(doc(listOf(user), idOf(r)), r);
    await batch.commit();
  }
  const saved = (await newest(user)).docs.map((d) => ({ ...d.data(), sent: true })).reverse();
  const sent = new Set(fresh.map(idOf));
  store([...saved, ...attempts().filter((r) => !r.sent && !sent.has(idOf(r)))]); // one may have come in meanwhile
}

export async function leaveAccount() {
  await sync().catch(() => {}); // what could not be sent stays in the browser
  await signOut(auth);
  leave();
}

async function clear(user) {
  for (let left = await newest(user); !left.empty; left = await newest(user)) {
    const batch = writeBatch(db);
    for (const d of left.docs) batch.delete(d.ref);
    await batch.commit();
  }
  store([]);
}
export const forgetAll = async () => clear(await person());

/** Deletes the results and then the account. Google asks who it is first, because Firebase refuses to delete after an old sign-in. */
export async function deleteAccount() {
  const user = auth.currentUser;
  await reauthenticateWithPopup(user, new GoogleAuthProvider());
  await clear(user);
  await deleteUser(user);
  leave();
}
