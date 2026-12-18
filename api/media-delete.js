// Vercel Function: POST /api/media-delete  { appId, postId }
// Removes the photos and videos of one post from Vercel Blob. Call it just
// before the post itself is deleted. Allowed for the post's author and for the
// founder; the post is read as the caller, so firestore.rules decide access,
// and only files listed on that post (inside its author's folder) are removed.
import { del } from '@vercel/blob';
import { corsHeaders, bearer, verifyMember, readDocAs, SAFE_ID, BLOB_URL } from './_auth.js';

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request) {
  const headers = corsHeaders(request);
  if (!process.env.BLOB_READ_WRITE_TOKEN) return Response.json({ removed: 0 }, { headers });
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400, headers }); }
  const { appId = 'lore-life-os-v1', postId } = body || {};
  if (!SAFE_ID.test(appId) || !SAFE_ID.test(String(postId || ''))) {
    return Response.json({ error: 'Bad request' }, { status: 400, headers });
  }
  const idToken = bearer(request);
  const member = await verifyMember(idToken);
  if (!member) return Response.json({ error: 'Sign in first' }, { status: 401, headers });

  const post = await readDocAs(idToken, `artifacts/${appId}/public/data/public_diaries/${postId}`);
  if (post.status !== 200 || !post.doc) return Response.json({ removed: 0 }, { headers });
  const fields = post.doc.fields || {};
  const authorUid = fields.authorUid?.stringValue || '';

  let allowed = authorUid === member.uid;
  if (!allowed) {
    const admin = await readDocAs(idToken, `artifacts/${appId}/public/data/admins/${member.uid}`);
    allowed = admin.status === 200;
  }
  if (!allowed) return Response.json({ error: 'Not allowed' }, { status: 403, headers });

  const urls = (fields.media?.arrayValue?.values || [])
    .map(v => v.mapValue?.fields?.url?.stringValue || '')
    .filter(u => BLOB_URL.test(u) && u.includes(`/posts/${authorUid}/`));
  if (urls.length) await del(urls);
  return Response.json({ removed: urls.length }, { headers });
}
