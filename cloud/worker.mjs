// Phoenix on Cloudflare: serves the page, and answers the app's requests under /api/.
import * as server from '../.cloud/server.mjs'; // src/*.gs joined by tools/cloud.mjs
import { files, version } from '../.cloud/site.mjs'; // the page, also from tools/cloud.mjs
import { createCalls } from './calls.mjs';
import { login, newChallenge, register, sessionCookie, signedInFor, signedOutCookie } from './auth.mjs';

const { call } = createCalls(server);
const RENEW_UNDER = 300 * 24 * 3600;
const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

const PAGE_HEADERS = {
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex', 'strict-transport-security': 'max-age=31536000'
};
function page(request, url) {
  const file = Object.hasOwn(files, url.pathname) ? files[url.pathname] : null;
  if (!file) return new Response('Not found', { status: 404 });
  // The page and sw.js are checked every time. Files with a version in their address never change.
  const headers = { ...PAGE_HEADERS, 'content-type': file[1], etag: `"${version}"`, 'cache-control': url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (request.headers.get('if-none-match')?.includes(version)) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : file[0], { headers });
}

async function handle(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/') && ['GET', 'HEAD'].includes(request.method)) return page(request, url);
  const name = url.pathname.slice('/api/'.length);
  if (request.method !== 'POST') return reply({ error: 'Phoenix does not know that request.' }, 405);
  // Another website cannot act for him: browsers always name the page that is asking.
  if (request.headers.get('origin') !== url.origin) return reply({ error: 'That request did not come from Phoenix.' }, 403);
  const input = await request.json().catch(() => ({}));

  if (name === 'challenge') return reply({ challenge: await newChallenge(env) });
  if (name === 'register' || name === 'login') {
    await (name === 'register' ? register : login)(env, url.origin, input);
    return reply({ ok: true }, 200, { 'set-cookie': await sessionCookie(env) });
  }
  const left = await signedInFor(request, env);
  if (!left) return reply({ error: 'Sign in to continue.', signIn: true }, 401);
  if (name === 'logout') return reply({ ok: true }, 200, { 'set-cookie': signedOutCookie() });
  if (!name.startsWith('call/')) return reply({ error: 'Phoenix does not know that request.' }, 404);
  const answer = await call(env.DB, name.slice('call/'.length), input.payload);
  return reply(answer, 200, left < RENEW_UNDER ? { 'set-cookie': await sessionCookie(env) } : {});
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); } catch (error) {
      // `code` and `status` mark messages written for him. Anything else is a fault he cannot act on.
      if (error.code && typeof error.code === 'string') return reply({ error: error.message, code: error.code }, 400);
      if (error.status) return reply({ error: error.message }, error.status);
      console.error(error.stack || error);
      return reply({ error: 'Phoenix could not save just now. Your changes are kept on this device and will be tried again.' }, 500);
    }
  }
};
