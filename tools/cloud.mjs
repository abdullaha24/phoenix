// Phoenix on Cloudflare. Full explanation: docs/CLOUD.md
//   npm run cloud -- build     put the page and server together in .cloud/
//   npm run cloud -- dev       run it here with sample data, at http://localhost:8788
//   npm run cloud -- deploy    the only way to release: test, publish, check the address, push main
//   npm run cloud -- status    is it online, and does the page match this repo?
//   npm run cloud -- link      make a one-time setup link for a new device
//   npm run cloud -- import f  fill the online data from an Excel copy of the Phoenix Sheet, then verify
//   npm run cloud -- verify f  compare the online data with that copy and with the live Google app
import { execFile, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.cloud'), site = path.join(out, 'site');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const WORKER = 'phoenix', DATABASE = 'phoenix';
const GS = ['Config', 'Domain', 'Setup', 'Storage', 'App'];
const say = message => console.log(`- ${message}`);
const stop = message => { throw new Error(message); };

export function serverSource() {
  const code = GS.map(name => read(`src/${name}.gs`)).join('\n');
  if (read('src/Domain.gs').includes('exposureCounts')) stop('The training rules now read exposureCounts. Load it in cloud/calls.mjs first.');
  const names = [...code.matchAll(/^function (\w+)/gm)].map(match => match[1]);
  return `import { SpreadsheetApp, PropertiesService, LockService, CacheService, Utilities } from '../cloud/sheet.mjs';\n${code}\n`
    + `export const functions = { ${names.filter(name => !['doGet', 'include_', 'setupProject'].includes(name)).join(', ')} };\n`
    + 'export { PHOENIX };\n'
    // Two pieces of work this version does not need: Google's cache, and a count nothing reads.
    + 'cacheBootstrap_ = () => false;\ncompletedExerciseExposures_ = () => ({});\n';
}

export function build() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'cloud/public'), site, { recursive: true });
  const strip = (text, tag) => text.trim().replace(new RegExp(`^<${tag}>`), '').replace(new RegExp(`</${tag}>$`), '').trim();
  const font = "@font-face{font-family:Inter;font-style:normal;font-weight:400 600;font-display:swap;src:url(/inter.woff2) format('woff2')}\n";
  const css = `${font}${strip(read('src/Styles.html'), 'style')}\n${read('cloud/sign-in.css')}`;
  const js = `${read('cloud/device.js')}\n${strip(read('src/Client.html'), 'script').replace(/^'use strict';/, '')}\n`;
  const tag = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
  const styles = `/app.css?v=${tag(css)}`, script = `/app.js?v=${tag(js)}`;
  const swap = (text, from, to) => { if (text.split(from).length !== 2) stop(`src/Index.html changed: expected one "${String(from).slice(0, 40)}".`); return text.replace(from, () => to); };
  let html = read('src/Index.html');
  const fonts = html.match(/<link rel="preconnect"[^\n]*rel="stylesheet">/)?.[0] || stop('src/Index.html no longer loads its font the known way.');
  html = swap(html, fonts, `<title>Phoenix</title><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon-192.png"><link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin>`);
  html = swap(html, '<base target="_top">', '');
  html = swap(html, '<link rel="icon" href="data:">', '<link rel="icon" href="/icon-192.png">');
  html = swap(html, "<?!= include_('Styles'); ?>", `<link rel="stylesheet" href="${styles}">`);
  html = swap(html, "<?!= include_('Client'); ?>", `<script src="${script}"></script>`);
  fs.writeFileSync(path.join(site, 'index.html'), html);
  fs.writeFileSync(path.join(site, 'app.css'), css);
  fs.writeFileSync(path.join(site, 'app.js'), js);
  const files = ['/', styles, script, '/inter.woff2', '/manifest.webmanifest', '/icon-192.png'];
  fs.writeFileSync(path.join(site, 'sw.js'), read('cloud/sw.js').replace('__VERSION__', `phoenix-${tag(html + css + js)}`).replace('__FILES__', JSON.stringify(files)));
  fs.writeFileSync(path.join(out, 'server.mjs'), serverSource());
  // The page travels inside the worker. Cloudflare's separate file upload uses its own short-lived pass,
  // which the cloud environment replaces with the saved key, so that upload is always refused from here.
  const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
  const names = fs.readdirSync(site).sort();
  for (const name of names) fs.renameSync(path.join(site, name), path.join(site, `${name}.bin`));
  fs.writeFileSync(path.join(out, 'site.mjs'), `${names.map((name, i) => `import file${i} from './site/${name}.bin';`).join('\n')}\nexport const version = '${tag(html + css + js)}';\nexport const files = { ${names.map((name, i) => `'${name === 'index.html' ? '/' : `/${name}`}': [file${i}, '${TYPES[name.split('.').pop()] || stop(`Unknown file type: ${name}`)}']`).join(', ')} };\n`);
  return tag(html + css + js);
}

// Wrangler and Cloudflare's API. The real key is added by the cloud environment's network, so only a
// placeholder is ever present here.
const cloudEnv = () => ({ ...process.env, CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN || 'added-by-the-network', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' });
const wrangler = (args, options = {}) => execFileSync(path.join(root, 'node_modules/.bin/wrangler'), args, { cwd: root, env: { ...cloudEnv(), ...options.env }, encoding: 'utf8', input: options.input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64e6 });
function api(route, method = 'GET', body) {
  const reply = JSON.parse(execFileSync('curl', ['-sS', '-m', '60', '-X', method, `https://api.cloudflare.com/client/v4${route}`, ...(body ? ['-H', 'content-type: application/json', '--data-binary', '@-'] : [])], { encoding: 'utf8', input: body ? JSON.stringify(body) : undefined, maxBuffer: 64e6 }));
  if (!reply.success) stop(`Cloudflare said: ${reply.errors?.map(item => item.message).join('; ') || 'unknown error'}`);
  return reply.result;
}
function account() { const all = api('/accounts'); return all.length === 1 ? all[0].id : stop(`Expected one Cloudflare account, found ${all.length}.`); }
function database(id) { return api(`/accounts/${id}/d1/database?name=${DATABASE}`).find(item => item.name === DATABASE)?.uuid; }
const address = id => `https://${WORKER}.${api(`/accounts/${id}/workers/subdomain`).subdomain}.workers.dev`;
const query = (id, db, sql, params = []) => api(`/accounts/${id}/d1/database/${db}/query`, 'POST', { sql, params });

function config(databaseId) {
  const file = path.join(out, 'wrangler.json');
  fs.writeFileSync(file, JSON.stringify({
    name: WORKER, main: '../cloud/worker.mjs', compatibility_date: '2026-12-01', workers_dev: true, preview_urls: false,
    observability: { enabled: true },
    d1_databases: [{ binding: 'DB', database_name: DATABASE, database_id: databaseId }]
  }, null, 2));
  return file;
}

async function prepareTables(id, db) {
  const { schemaSql } = await import(pathToFileURL(path.join(root, 'cloud/sheet.mjs')));
  const { PHOENIX } = await import(pathToFileURL(path.join(out, 'server.mjs')));
  for (const sql of schemaSql(PHOENIX.HEADERS)) query(id, db, sql);
  return PHOENIX.HEADERS;
}

async function deploy() {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain')) stop('Commit your changes on main first, so what is online always matches a commit.');
  git('fetch', '--quiet', 'origin', 'main');
  if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') stop('GitHub main has newer commits. Run: git pull --ff-only origin main');
  const run = args => new Promise(done => execFile(process.execPath, args, { cwd: root, maxBuffer: 64e6, timeout: 300_000 }, (error, text, errors) => done(error && `${text}\n${errors}`.slice(-3000))));
  const tests = fs.readdirSync(path.join(root, 'tests')).filter(name => name.endsWith('.test.mjs')).map(name => `tests/${name}`);
  const failed = await run(['--test', ...tests]) || await run(['tools/cloud-check.mjs']);
  if (failed) stop(`Tests failed. Nothing was published.\n${failed}`);
  say('All tests pass.');
  const version = build(), id = account();
  const db = database(id) || api(`/accounts/${id}/d1/database`, 'POST', { name: DATABASE, primary_location_hint: 'apac' }).uuid;
  await prepareTables(id, db);
  const file = config(db), env = { CLOUDFLARE_ACCOUNT_ID: id };
  const isNew = !api(`/accounts/${id}/workers/scripts`).some(item => item.id === WORKER);
  wrangler(['deploy', '--config', file], { env });
  // Signs the sign-in cookies. Made here once, stored only at Cloudflare, never printed.
  if (isNew || !wrangler(['secret', 'list', '--config', file], { env }).includes('SESSION_KEY')) wrangler(['secret', 'put', 'SESSION_KEY', '--config', file], { env, input: crypto.randomBytes(48).toString('base64') });
  const url = address(id);
  for (let attempt = 0; ; attempt++) {
    const page = fetchText(`${url}/sw.js`), closed = fetchText(`${url}/api/call/bootstrapApp`, { method: 'POST', headers: { origin: url } });
    if (page.text.includes(`phoenix-${version}`) && closed.status === 401) break;
    if (attempt === 20) stop(`The new version is not answering as expected (page ${page.status}, sign-in ${closed.status}).`);
    await new Promise(done => setTimeout(done, 3000));
  }
  say(`Published at ${url}`);
  say('A visitor without a passkey gets no data.');
  git('push', '--quiet', 'origin', 'main');
  say('Pushed to main.');
}
function fetchText(url, options = {}) {
  const args = ['-sS', '-m', '20', '-w', '\n%{http_code}', '-X', options.method || 'GET', ...Object.entries(options.headers || {}).flatMap(([k, v]) => ['-H', `${k}: ${v}`]), url];
  try { const text = execFileSync('curl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); const at = text.lastIndexOf('\n'); return { text: text.slice(0, at), status: Number(text.slice(at + 1)) }; } catch { return { text: '', status: 0 }; }
}

function status() {
  const version = build(), url = address(account()), online = fetchText(`${url}/sw.js`).text.match(/phoenix-(\w+)/)?.[1] || stop('Phoenix is not answering.');
  say(`Phoenix is online at ${url}`);
  say(online === version ? 'The page online matches this repo.' : 'The page online differs from this repo: something is not published yet.');
}

async function link() {
  const id = account(), db = database(id) || stop('Phoenix is not on Cloudflare yet. Run deploy first.');
  const code = crypto.randomBytes(24).toString('base64url'), hours = 24;
  query(id, db, 'INSERT INTO _setup VALUES (?, ?)', [crypto.createHash('sha256').update(code).digest('hex'), Date.now() + hours * 3600_000]);
  say(`Works once, for ${hours} hours. Give it only to Abdullah:`);
  console.log(`${address(id)}/#setup=${code}`);
}

const [command] = process.argv.slice(2), kit = { account, database, query, wrangler, config, prepareTables, build, say, stop };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (command === 'build') { build(); say('Built in .cloud/'); }
    else if (command === 'deploy') await deploy();
    else if (command === 'status') status();
    else if (command === 'link') await link();
    else if (command === 'dev') await (await import('./cloud-dev.mjs')).dev();
    else if (command === 'import') await (await import('./cloud-import.mjs')).importSheet(process.argv[3], kit);
    else if (command === 'verify') await (await import('./cloud-import.mjs')).verify(process.argv[3], kit);
    else stop('Use build, dev, status, deploy, link, import or verify.');
  } catch (error) { console.error(`STOPPED: ${String(error.stderr || error.message).slice(-1500)}`); process.exitCode = 1; }
}
