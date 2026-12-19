// Vercel Function: POST /api/notify
// Sends an iPhone push alert ("new message from …") to a friend's phones.
//
// Who may send: the caller's Firebase ID token is used to read the friend's push
// tokens through the Firestore REST API, so firestore.rules decide: only that
// person's friends (who haven't been blocked) can read them.
//
// Needs these Vercel environment variables (Apple Developer → Keys → APNs key):
//   APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY (the .p8 file's text), optional APNS_BUNDLE_ID
// and the Firebase project id (VITE_FIREBASE_PROJECT_ID, already set for the site).
import http2 from 'node:http2';
import crypto from 'node:crypto';

const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost']);
function corsHeaders(request) {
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

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

let cachedJwt = null;
let cachedAt = 0;
function apnsJwt(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedJwt && now - cachedAt < 45 * 60) return cachedJwt;
  const header = b64url(JSON.stringify({ alg: 'ES256', kid: env.APNS_KEY_ID }));
  const claims = b64url(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: now }));
  const key = env.APNS_KEY.includes('BEGIN PRIVATE KEY') ? env.APNS_KEY.replace(/\\n/g, '\n') : `-----BEGIN PRIVATE KEY-----\n${env.APNS_KEY}\n-----END PRIVATE KEY-----`;
  const sig = crypto.sign('sha256', Buffer.from(`${header}.${claims}`), { key, dsaEncoding: 'ieee-p1363' });
  cachedJwt = `${header}.${claims}.${b64url(sig)}`;
  cachedAt = now;
  return cachedJwt;
}

function sendApns(session, deviceToken, payload, env) {
  return new Promise((resolve) => {
    const req = session.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceToken}`,
      authorization: `bearer ${apnsJwt(env)}`,
      'apns-topic': env.APNS_BUNDLE_ID || 'com.lorelife.app',
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
    });
    let status = 0;
    req.on('response', (h) => { status = h[':status']; });
    req.on('data', () => {});
    req.on('end', () => resolve(status));
    req.on('error', () => resolve(0));
    req.end(JSON.stringify(payload));
  });
}

export async function POST(request) {
  const headers = corsHeaders(request);
  const env = process.env;
  if (!env.APNS_KEY || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) {
    return Response.json({ sent: 0, reason: 'push not set up' }, { status: 200, headers });
  }
  const projectId = env.FIREBASE_PROJECT_ID || env.VITE_FIREBASE_PROJECT_ID;
  const auth = request.headers.get('authorization') || '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400, headers }); }
  const { appId = 'lore-life-os-v1', toUid, fromName = 'Lore', fromCode = '', preview = '' } = body || {};
  // The alert's title says who wrote. A name that's still the default (or empty)
  // tells nobody anything, so use the sender's username then.
  const nameRaw = String(fromName || '').trim();
  const code = /^[A-Za-z0-9._-]{1,40}$/.test(String(fromCode)) ? String(fromCode) : '';
  const senderTitle = (!nameRaw || nameRaw === 'Lore Explorer') && code ? `@${code}` : (nameRaw || 'Lore');
  const safe = /^[A-Za-z0-9_-]{1,128}$/;
  if (!idToken || !projectId || !safe.test(appId) || !safe.test(String(toUid || ''))) {
    return Response.json({ error: 'Bad request' }, { status: 400, headers });
  }

  // Read the friend's push tokens as the caller (Firestore checks the ID token and the rules).
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/artifacts/${appId}/users/${toUid}/push_tokens?pageSize=10`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${idToken}` } });
  if (!res.ok) return Response.json({ sent: 0, reason: 'not allowed' }, { status: 403, headers });
  const data = await res.json();
  const tokens = (data.documents || [])
    .map(d => d.fields?.token?.stringValue)
    .filter(tk => typeof tk === 'string' && /^[0-9a-fA-F]{32,200}$/.test(tk));
  if (!tokens.length) return Response.json({ sent: 0 }, { headers });

  // The sender's uid, from the token Firestore just accepted.
  let fromUid = '';
  try { fromUid = JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).user_id || ''; } catch {}

  const payload = {
    aps: {
      alert: { title: senderTitle.slice(0, 60), subtitle: code && senderTitle !== `@${code}` ? `@${code}` : undefined, body: String(preview).slice(0, 140) || '💌' },
      sound: 'default',
      'thread-id': fromUid,
    },
    fromUid,
  };

  const session = http2.connect('https://api.push.apple.com');
  try {
    const results = await Promise.all(tokens.map(tk => sendApns(session, tk, payload, env)));
    return Response.json({ sent: results.filter(s => s === 200).length }, { headers });
  } finally {
    session.close();
  }
}
