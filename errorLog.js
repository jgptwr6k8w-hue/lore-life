// Sends app errors (crashes in the screen code) to the founder panel, so we
// learn when Lore breaks for someone. Only the error text is sent, never what
// the person wrote. At most a few per session.
import { collection } from 'firebase/firestore';
import { addDoc } from './firestoreOffline.js';
import { db, appId, auth } from './firebase.js';
import { platform } from './native.js';

const MAX_PER_SESSION = 5;
let sent = 0;
let installed = false;
const seen = new Set();

function report(kind, err) {
  try {
    const user = auth.currentUser;
    if (!user || user.isAnonymous || sent >= MAX_PER_SESSION) return;
    const message = String(err?.message || err || 'Unknown error').slice(0, 300);
    if (seen.has(message)) return;
    seen.add(message);
    sent += 1;
    addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'error_logs'), {
      uid: user.uid,
      kind,
      message,
      stack: String(err?.stack || '').slice(0, 1000),
      platform: String(platform || 'web').slice(0, 20),
      page: String(location.hash || location.pathname || '').slice(0, 100),
      at: Date.now(),
    }).catch(() => {});
  } catch {
    // Never let error reporting cause its own error.
  }
}

export function installErrorLogging() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => {
    // "Script error." means a script from another site failed and the browser
    // hides the details; keep where it came from so the log is still useful.
    if (!e.error) {
      const where = String(e.filename || '').split(/[?#]/)[0];
      report('error', { message: e.message || 'Script error.', stack: where ? `from ${where}:${e.lineno || 0}` : 'from another site (details hidden by the browser)' });
      return;
    }
    report('error', e.error);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    // Network hiccups and permission refusals are expected, not crashes.
    if (r?.code === 'permission-denied' || r?.code === 'unavailable' || /network|fetch/i.test(String(r?.message || ''))) return;
    report('promise', r);
  });
}
