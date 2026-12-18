// Photos and videos on posts. Files go to Vercel Blob through /api/upload,
// which checks the person is a signed-in member and caps the size.
import { auth } from './firebase.js';
import { apiUrl } from './native.js';

export const MAX_PHOTOS = 4;
export const MAX_VIDEO_SECONDS = 30;
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

// Shrinks a photo to a JPEG no wider or taller than maxDim.
function shrinkImage(file, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      w = Math.round(w * scale); h = Math.round(h * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      canvas.toBlob(b => (b ? resolve({ blob: b, w, h }) : reject(new Error('image'))), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

function videoInfo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => {
      const info = { duration: v.duration, w: v.videoWidth, h: v.videoHeight };
      URL.revokeObjectURL(url);
      resolve(info);
    };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    v.src = url;
  });
}

// Turns picked files into items ready to preview and upload.
// Returns { items, error } where error is 'tooMany' | 'videoTooLong' | 'videoTooBig' | 'mix' | 'badFile'.
export async function prepareMedia(files, existing = []) {
  const list = Array.from(files || []);
  const items = [];
  let error = '';
  for (const file of list) {
    const isVideo = file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name || '');
    const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(file.name || '');
    const all = [...existing, ...items];
    if (isVideo) {
      if (all.length) { error = 'mix'; continue; }
      if (file.size > MAX_VIDEO_BYTES) { error = 'videoTooBig'; continue; }
      const info = await videoInfo(file);
      if (info && info.duration > MAX_VIDEO_SECONDS + 0.5) { error = 'videoTooLong'; continue; }
      const ext = (file.name.match(/\.(mov|mp4|m4v|webm)$/i)?.[1] || (file.type.includes('quicktime') ? 'mov' : 'mp4')).toLowerCase();
      items.push({ type: 'video', blob: file, ext, contentType: file.type || (ext === 'mov' ? 'video/quicktime' : 'video/mp4'), w: info?.w || 0, h: info?.h || 0, preview: URL.createObjectURL(file) });
      break; // one video per post
    } else if (isImage) {
      if (all.some(i => i.type === 'video')) { error = 'mix'; continue; }
      if (all.length >= MAX_PHOTOS) { error = 'tooMany'; break; }
      try {
        const { blob, w, h } = await shrinkImage(file);
        items.push({ type: 'image', blob, ext: 'jpg', contentType: 'image/jpeg', w, h, preview: URL.createObjectURL(blob) });
      } catch { error = 'badFile'; }
    } else {
      error = 'badFile';
    }
  }
  return { items, error };
}

// Uploads prepared items and returns what goes on the post: [{ type, url, w, h }].
export async function uploadMedia(items, appId, onProgress) {
  if (!items.length) return [];
  const { upload } = await import('@vercel/blob/client');
  const user = auth.currentUser;
  if (!user) throw new Error('signin');
  const idToken = await user.getIdToken();
  const total = items.reduce((s, i) => s + (i.blob.size || 0), 0) || 1;
  const done = new Array(items.length).fill(0);
  const out = [];
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    const name = `posts/${user.uid}/${Date.now()}-${n}.${it.ext}`;
    const res = await upload(name, it.blob, {
      access: 'public',
      handleUploadUrl: apiUrl('/api/upload'),
      headers: { Authorization: `Bearer ${idToken}` },
      clientPayload: JSON.stringify({ appId }),
      contentType: it.contentType,
      multipart: it.blob.size > 8 * 1024 * 1024,
      onUploadProgress: ({ loaded }) => {
        done[n] = loaded;
        onProgress?.(Math.min(99, Math.round((done.reduce((a, b) => a + b, 0) / total) * 100)));
      },
    });
    out.push({ type: it.type, url: res.url, w: it.w || 0, h: it.h || 0 });
  }
  onProgress?.(100);
  return out;
}

// Removes a post's files from storage. Call before deleting the post.
export async function deletePostMedia(entry, appId) {
  if (!entry || !Array.isArray(entry.media) || !entry.media.length) return;
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    await fetch(apiUrl('/api/media-delete'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ appId, postId: entry.id }),
    });
  } catch (err) {
    console.error(err);
  }
}
