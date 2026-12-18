// Vercel Function for POST /api/gemini (same logic as netlify/functions/gemini.mjs).
// The Gemini key stays on the server. Only signed-in Lore members can use it,
// and each account gets a daily allowance so nobody can drain the quota.
import { handleGemini } from '../server/gemini.js';
import { corsHeaders as baseCors, bearer, verifyMember, firebaseEnv, SAFE_ID } from './_auth.js';

const DAILY_LIMIT = Number(process.env.SANAD_DAILY_LIMIT) || 60;

function corsHeaders(request) {
  const h = baseCors(request);
  return h;
}

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

// Adds one to today's counter for this account, as the account itself, so the
// Firestore rules make sure the counter only ever goes up by one.
async function countUse(idToken, uid, appId) {
  const { projectId } = firebaseEnv();
  const day = new Date().toISOString().slice(0, 10);
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/artifacts/${appId}/users/${uid}/ai_usage/${day}`;
  const auth = { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' };
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await fetch(base, { headers: auth });
    let count = 0, pre;
    if (cur.status === 200) {
      const d = await cur.json();
      count = Number(d.fields?.count?.integerValue || 0);
      pre = `currentDocument.updateTime=${encodeURIComponent(d.updateTime)}`;
    } else if (cur.status === 404) {
      pre = 'currentDocument.exists=false';
    } else {
      return { ok: false, status: 503 };
    }
    if (count >= DAILY_LIMIT) return { ok: false, status: 429 };
    const res = await fetch(`${base}?updateMask.fieldPaths=count&${pre}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ fields: { count: { integerValue: String(count + 1) } } }),
    });
    if (res.ok) return { ok: true };
    if (res.status !== 400 && res.status !== 409 && res.status !== 412) return { ok: false, status: 503 };
  }
  return { ok: false, status: 503 };
}

export async function POST(request) {
  const headers = corsHeaders(request);
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400, headers });
  }
  const ar = body?.lang === 'ar';
  const idToken = bearer(request);
  const member = await verifyMember(idToken);
  if (!member) {
    return Response.json({ error: ar ? 'سجّل دخولك أول' : 'Please sign in first' }, { status: 401, headers });
  }
  const appId = SAFE_ID.test(String(body?.appId || '')) ? body.appId : 'lore-life-os-v1';
  const use = await countUse(idToken, member.uid, appId);
  if (!use.ok) {
    const msg = use.status === 429
      ? (ar ? 'وصلت حد سند لليوم، نكمل بكرة' : "You've reached today's limit with سند. Let's continue tomorrow")
      : (ar ? 'سند مو متاح الحين، جرّب بعد شوي' : 'سند is not available right now, try again soon');
    return Response.json({ error: msg, code: use.status === 429 ? 'daily_limit' : 'unavailable' }, { status: use.status === 429 ? 403 : 503, headers });
  }
  const { status, json } = await handleGemini(body, process.env);
  return Response.json(json, { status, headers });
}
