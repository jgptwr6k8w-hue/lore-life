// Shared helpers for the media functions (files starting with "_" are not routes).
const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost']);

export function corsHeaders(request) {
  const origin = request.headers.get('origin');
  if (!origin || !APP_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const BLOB_URL = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/posts\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9._-]{1,200}$/;

export function firebaseEnv() {
  const env = process.env;
  return {
    projectId: env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID,
    apiKey: env.FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY,
  };
}

export function bearer(request) {
  const auth = request.headers.get('authorization') || '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : '';
}

// Checks a Firebase ID token with Google and returns the signed-in account,
// or null. Guest (anonymous) accounts don't count.
export async function verifyMember(idToken) {
  const { apiKey } = firebaseEnv();
  if (!idToken || !apiKey) return null;
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  const u = data?.users?.[0];
  if (!u?.localId || u.disabled) return null;
  const hasSignIn = Boolean(u.email) || (Array.isArray(u.providerUserInfo) && u.providerUserInfo.length > 0);
  return hasSignIn ? { uid: u.localId } : null;
}

// Reads one Firestore document as the caller, so firestore.rules decide.
// Returns { status, doc }.
export async function readDocAs(idToken, path) {
  const { projectId } = firebaseEnv();
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const doc = res.ok ? await res.json().catch(() => null) : null;
  return { status: res.status, doc };
}
