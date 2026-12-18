// Vercel Function: POST /api/upload
// Gives a signed-in Lore member a short-lived token to upload one photo or
// video for a post straight to Vercel Blob. Only members who aren't suspended
// may upload, only into their own folder, and only images or short videos.
import { handleUpload } from '@vercel/blob/client';
import { corsHeaders, bearer, verifyMember, readDocAs, SAFE_ID } from './_auth.js';

const MAX_IMAGE = 8 * 1024 * 1024;   // photos are shrunk on the phone first
const MAX_VIDEO = 30 * 1024 * 1024;  // about 30 seconds of phone video

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request) {
  const headers = corsHeaders(request);
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json({ error: 'media storage not set up' }, { status: 503, headers });
  }
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400, headers }); }

  const idToken = bearer(request);
  const member = await verifyMember(idToken);
  if (!member) return Response.json({ error: 'Sign in first' }, { status: 401, headers });

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        let appId = 'lore-life-os-v1';
        try { appId = JSON.parse(clientPayload || '{}').appId || appId; } catch {}
        if (!SAFE_ID.test(appId)) throw new Error('Bad app');
        // Suspended accounts can't upload.
        const banned = await readDocAs(idToken, `artifacts/${appId}/public/data/banned/${member.uid}`);
        if (banned.status === 200) throw new Error('Account suspended');
        const prefix = `posts/${member.uid}/`;
        if (!pathname.startsWith(prefix) || !/^[A-Za-z0-9._-]{1,200}$/.test(pathname.slice(prefix.length))) {
          throw new Error('Bad path');
        }
        const isVideo = /\.(mp4|mov|m4v|webm)$/i.test(pathname);
        return {
          allowedContentTypes: isVideo
            ? ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm']
            : ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
          maximumSizeInBytes: isVideo ? MAX_VIDEO : MAX_IMAGE,
          addRandomSuffix: true,
          validUntil: Date.now() + 10 * 60 * 1000,
        };
      },
    });
    return Response.json(result, { headers });
  } catch (err) {
    return Response.json({ error: err.message || 'Upload refused' }, { status: 400, headers });
  }
}
