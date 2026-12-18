// Vercel Function for POST /api/gemini (same logic as netlify/functions/gemini.mjs).
import { handleGemini } from '../server/gemini.js';

// The iPhone app's pages come from capacitor://localhost, so it needs CORS.
const APP_ORIGINS = new Set(['capacitor://localhost', 'ionic://localhost', 'http://localhost', 'https://localhost']);

function corsHeaders(request) {
  const origin = request.headers.get('origin');
  if (!origin || !APP_ORIGINS.has(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export async function OPTIONS(request) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function POST(request) {
  const headers = corsHeaders(request);
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400, headers });
  }
  const { status, json } = await handleGemini(body, process.env);
  return Response.json(json, { status, headers });
}
