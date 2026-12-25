// Google access for the release tools. Uses the clasp login in ~/.clasprc.json
// (restored by .claude/hooks/session-start.sh). The token is never printed or stored.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LOGIN_FILE = path.join(os.homedir(), '.clasprc.json');
let cached = null;

export async function accessToken() {
  if (cached && cached.expires > Date.now()) return cached.token;
  let login;
  try { login = JSON.parse(fs.readFileSync(LOGIN_FILE, 'utf8')).tokens.default; } catch {
    throw new Error('Google login is missing (~/.clasprc.json). Run .claude/hooks/session-start.sh and follow its message.');
  }
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: login.client_id, client_secret: login.client_secret, refresh_token: login.refresh_token, grant_type: 'refresh_token' }),
    signal: AbortSignal.timeout(30_000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google refused the saved login (${response.status} ${body.error || ''}).`);
  cached = { token: body.access_token, expires: Date.now() + (body.expires_in - 300) * 1000 };
  return cached.token;
}

// Reads retry on temporary Google errors. Writes never do: the caller reads back instead.
async function request(url, method = 'GET', body) {
  const attempts = method === 'GET' ? 4 : 1;
  for (let attempt = 1; ; attempt++) {
    let response, failure;
    try {
      response = await fetch(url, {
        method,
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(90_000)
      });
      if (response.ok) return await response.json();
      const detail = await response.json().catch(() => ({}));
      failure = new Error(`Google API ${method} failed: ${response.status} ${detail.error?.message || ''}`.trim());
    } catch (error) { failure = error; }
    const temporary = !response || response.ok || response.status === 429 || response.status >= 500;
    if (!temporary || attempt >= attempts) throw failure;
    await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
  }
}

export function appsScript(scriptId) {
  const base = `https://script.googleapis.com/v1/projects/${scriptId}`;
  return {
    project: () => request(base),
    content: async version => (await request(`${base}/content${version ? `?versionNumber=${version}` : ''}`)).files,
    putContent: files => request(`${base}/content`, 'PUT', { files }),
    deployments: async () => (await request(`${base}/deployments?pageSize=50`)).deployments,
    createVersion: description => request(`${base}/versions`, 'POST', { description }),
    pointDeployment: (id, versionNumber, description) => request(`${base}/deployments/${id}`, 'PUT', {
      deploymentConfig: { scriptId, versionNumber, manifestFileName: 'appsscript', description }
    })
  };
}

export const driveFile = id =>
  request(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,createdTime,trashed`);
