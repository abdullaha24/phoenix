// Only Abdullah can open Phoenix. A passkey (fingerprint, face or screen lock) signs a device in for
// about a year. Adding a passkey needs a one-time setup link made by `npm run cloud -- link`.
const YEAR = 400 * 24 * 3600, CHALLENGE_LIFE = 5 * 60_000;
const COOKIE = '__Host-phoenix';
const utf8 = new TextEncoder();
const problem = (message, status = 401) => Object.assign(new Error(message), { status });

export const toBase64Url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromBase64Url = text => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const sha256Hex = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

const hmacKey = secret => {
  if (!secret || secret.length < 32) throw problem('Phoenix sign-in is not configured.', 500);
  return crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
};
async function sign(secret, purpose, body) { return `${body}.${toBase64Url(await crypto.subtle.sign('HMAC', await hmacKey(secret), utf8.encode(`${purpose}:${body}`)))}`; }
async function open(secret, purpose, token) {
  const at = String(token || '').lastIndexOf('.');
  if (at < 1) return null;
  const body = token.slice(0, at);
  let signature; try { signature = fromBase64Url(token.slice(at + 1)); } catch { return null; }
  return (await crypto.subtle.verify('HMAC', await hmacKey(secret), signature, utf8.encode(`${purpose}:${body}`))) ? body : null;
}

const cookieHeader = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
export const signedOutCookie = () => cookieHeader('', 0);
export async function sessionCookie(env) { return cookieHeader(await sign(env.SESSION_KEY, 'session', String(Math.floor(Date.now() / 1000) + YEAR)), YEAR); }

// Returns seconds left, or 0 when the visitor is not signed in.
export async function signedInFor(request, env) {
  const cookie = (request.headers.get('cookie') || '').split(/;\s*/).find(part => part.startsWith(`${COOKIE}=`));
  const expires = Number(await open(env.SESSION_KEY, 'session', cookie?.slice(COOKIE.length + 1)));
  return Math.max(0, (expires || 0) - Math.floor(Date.now() / 1000));
}

export const newChallenge = env => sign(env.SESSION_KEY, 'challenge', `${Date.now()}.${crypto.randomUUID()}`);

async function readClientData(encoded, type, env, origin) {
  const bytes = fromBase64Url(encoded);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  const body = await open(env.SESSION_KEY, 'challenge', new TextDecoder().decode(fromBase64Url(data.challenge)));
  if (!body || Date.now() - Number(body.split('.')[0]) > CHALLENGE_LIFE) throw problem('That sign-in took too long. Try again.');
  if (data.type !== type || data.origin !== origin) throw problem('That sign-in was for a different address.');
  return bytes;
}

const ALGORITHMS = {
  [-7]: { import: { name: 'ECDSA', namedCurve: 'P-256' }, verify: { name: 'ECDSA', hash: 'SHA-256' }, signature: derToRaw },
  [-257]: { import: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, verify: { name: 'RSASSA-PKCS1-v1_5' }, signature: bytes => bytes }
};

export async function register(env, origin, { code, id, publicKey, algorithm, clientData }) {
  await readClientData(clientData, 'webauthn.create', env, origin);
  const kind = ALGORITHMS[algorithm];
  if (!kind || !/^[\w-]{16,1400}$/.test(id || '')) throw problem('This device offered a kind of passkey Phoenix cannot use.', 400);
  await crypto.subtle.importKey('spki', fromBase64Url(publicKey), kind.import, false, ['verify']);
  // Using up the code and storing the passkey happen together, so one link makes one passkey.
  const hash = await sha256Hex(String(code || '')), now = Date.now();
  const [stored] = await env.DB.batch([
    env.DB.prepare('INSERT INTO _passkeys SELECT ?, ?, ?, ? FROM _setup WHERE codeHash = ? AND expiresAt > ?').bind(id, publicKey, algorithm, new Date(now).toISOString(), hash, now),
    env.DB.prepare('DELETE FROM _setup WHERE codeHash = ? OR expiresAt <= ?').bind(hash, now)
  ]);
  if (stored.meta.changes !== 1) throw problem('This setup link was already used or has expired. Ask Claude for a new one.');
}

export async function login(env, origin, { id, clientData, authenticatorData, signature }) {
  const client = await readClientData(clientData, 'webauthn.get', env, origin);
  const passkey = await env.DB.prepare('SELECT publicKey, algorithm FROM _passkeys WHERE id = ?').bind(String(id || '')).first();
  if (!passkey) throw problem('This passkey does not belong to Phoenix. Ask Claude for a new setup link.');
  const data = fromBase64Url(authenticatorData), kind = ALGORITHMS[passkey.algorithm];
  const site = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(new URL(origin).hostname)));
  const USER_PRESENT = 1, USER_VERIFIED = 4;
  if (data.length < 37 || !site.every((byte, index) => byte === data[index]) || !(data[32] & USER_PRESENT) || !(data[32] & USER_VERIFIED)) throw problem('This device did not confirm it was you. Try again.');
  const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', client));
  const signed = new Uint8Array(data.length + clientHash.length); signed.set(data); signed.set(clientHash, data.length);
  const key = await crypto.subtle.importKey('spki', fromBase64Url(passkey.publicKey), kind.import, false, ['verify']);
  if (!(await crypto.subtle.verify(kind.verify, key, kind.signature(fromBase64Url(signature)), signed))) throw problem('That passkey was not accepted. Try again.');
}

// Devices send the signature as two DER numbers. WebCrypto wants 32 + 32 plain bytes.
export function derToRaw(der) {
  const raw = new Uint8Array(64);
  let at = 2;
  for (const end of [32, 64]) {
    if (der[at] !== 2) throw problem('That passkey was not accepted. Try again.');
    const length = der[at + 1]; let number = der.slice(at + 2, at + 2 + length);
    while (number.length > 32 && number[0] === 0) number = number.slice(1);
    if (number.length > 32) throw problem('That passkey was not accepted. Try again.');
    raw.set(number, end - number.length); at += 2 + length;
  }
  return raw;
}
