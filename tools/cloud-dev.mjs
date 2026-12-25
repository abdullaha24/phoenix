// Runs the Cloudflare version on this computer, with Cloudflare's own runtime and sample data.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from './cloud.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, '.cloud');

export async function dev({ port = 8788, rows } = {}) {
  build();
  const { schemaSql } = await import(pathToFileURL(path.join(root, 'cloud/sheet.mjs')));
  const { PHOENIX, functions } = await import(pathToFileURL(path.join(out, 'server.mjs')));
  const at = new Date().toISOString();
  rows ||= {
    Exercises: functions.seedExercises_(), Templates: functions.seedTemplates_(),
    RotationEntries: functions.seedTemplates_().filter(row => row.kind === 'strength').map((row, i) => ({ id: `rotation-${i}`, workoutId: row.id, position: i, active: true, version: 1, updatedAt: at })),
    Meta: Object.entries({ installedProgramRevision: PHOENIX.PROGRAM_REVISION, rotationIndex: 0, rotationVersion: 1, appRevision: 1, activeSessionId: '' }).map(([key, value]) => ({ key, value })),
    Settings: [{ key: 'theme', valueJson: '"dark"', updatedAt: at }]
  };
  const literal = value => (typeof value === 'number' ? String(value) : `'${String(value ?? '').replaceAll("'", "''")}'`);
  // A test entry point: the real worker, plus a way to fill the local database and add a setup code.
  fs.writeFileSync(path.join(out, 'dev.mjs'), `import worker from '../cloud/worker.mjs';
export default { async fetch(request, env, context) {
  if (new URL(request.url).pathname !== '/api/dev-fill') return worker.fetch(request, env, context);
  for (const sql of await request.json()) await env.DB.prepare(sql).run();
  return new Response('ok');
} };\n`);
  const config = path.join(out, 'wrangler.dev.json');
  fs.writeFileSync(config, JSON.stringify({ name: 'phoenix-dev', main: 'dev.mjs', compatibility_date: '2026-12-01', vars: { SESSION_KEY: 'only-for-this-computer-only-for-this-computer' }, d1_databases: [{ binding: 'DB', database_name: 'dev', database_id: 'dev' }] }));
  const child = spawn(path.join(root, 'node_modules/.bin/wrangler'), ['dev', '--config', config, '--port', String(port), '--ip', '127.0.0.1', '--persist-to', path.join(out, 'dev-data'), '--log-level', 'warn'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
  let log = ''; for (const stream of [child.stdout, child.stderr]) stream.on('data', text => { log += text; });
  const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already stopped */ } };
  const url = `http://localhost:${port}`;
  const fill = list => fetch(`http://127.0.0.1:${port}/api/dev-fill`, { method: 'POST', body: JSON.stringify(list) }).then(async reply => { if (!reply.ok) throw new Error(await reply.text()); });
  for (let attempt = 0; ; attempt++) {
    try { await fill(schemaSql(PHOENIX.HEADERS)); break; } catch (error) { if (attempt === 60) { stop(); throw new Error(`The local version did not start. ${error.message}\n${log.slice(-800)}`); } await new Promise(done => setTimeout(done, 500)); }
  }
  await fill(Object.entries(rows).flatMap(([name, list]) => list.map(row => `INSERT INTO ${name} (${Object.keys(row).filter(key => PHOENIX.HEADERS[name].includes(key)).map(key => `"${key}"`).join(', ')}) VALUES (${Object.keys(row).filter(key => PHOENIX.HEADERS[name].includes(key)).map(key => literal(row[key])).join(', ')})`)));
  const { sha256Hex } = await import(pathToFileURL(path.join(root, 'cloud/auth.mjs')));
  await fill([`INSERT INTO _setup VALUES ('${await sha256Hex('dev')}', ${Date.now() + 864e5})`]);
  console.log(`- Phoenix on Cloudflare's local runtime: ${url}/#setup=dev`);
  return { url, stop, fill, log: () => log };
}
