// The project for accounts. This text only names the project and is meant to be public; firestore.rules guards the data. Never put a service account or private key here.
// null: there are no accounts, and results stay in the browser.
const config = null;

export const EMULATOR = Boolean(import.meta.env.VITE_FIREBASE_EMULATOR); // tests with Firebase on this computer
export default EMULATOR ? { apiKey: 'demo', projectId: 'demo-precineer', authDomain: 'demo-precineer.firebaseapp.com' } : config;
