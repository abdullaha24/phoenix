// Phoenix releases. Full explanation: docs/RELEASE.md
//   npm run live                      what is live, and does it match this repo?
//   npm run live:check                open the real app at phone size, read-only
//   npm run ship -- "what changed"    test, check on Google, release, verify, commit, push
//   npm run rollback [-- version]     put an earlier version back
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appsScript, driveFile } from './google.mjs';
import { checkLiveApp } from './live-app.mjs';
import { backupProblem, changedFiles, dataProblems, needsSheetBackup, readSource, sourceHash, workoutInProgress } from './release-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const liveFile = path.join(root, 'live.json');
const artifacts = path.join(root, '.artifacts');
const { scriptId } = JSON.parse(fs.readFileSync(path.join(root, '.clasp.json'), 'utf8'));
const live = JSON.parse(fs.readFileSync(liveFile, 'utf8'));
const google = appsScript(scriptId);
const OWNER_ONLY = { access: 'MYSELF', executeAs: 'USER_DEPLOYING' };
const CACHE_MS = 125_000; // Phoenix caches its start-up data for 120 seconds.

const say = message => console.log(`- ${message}`);
const stop = message => { throw new Error(message); };
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const run = args => new Promise((resolve, reject) => execFile(process.execPath, args, { cwd: root, maxBuffer: 64e6, timeout: 300_000 }, (error, out, err) =>
  error ? reject(new Error(`Checks failed: node ${args.join(' ')}\n${`${out}\n${err}`.slice(-4000)}`)) : resolve(out)));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const execUrl = () => `https://script.google.com/macros/s/${live.deploymentId}/exec`;
const clientOf = files => files.find(file => file.name === 'Client').source;

function phoneState(deployment) {
  const { access, executeAs } = deployment.entryPoints.find(entry => entry.entryPointType === 'WEB_APP').webApp.entryPointConfig;
  return { version: deployment.deploymentConfig.versionNumber, access, executeAs };
}

async function deploymentState() {
  const all = await google.deployments();
  const phone = all.find(item => item.deploymentId === live.deploymentId) || stop('The Phoenix deployment no longer exists.');
  const test = all.find(item => !item.deploymentConfig.versionNumber) || stop('The Apps Script test deployment is missing.');
  return { ...phoneState(phone), devUrl: `https://script.google.com/macros/s/${test.deploymentId}/dev` };
}
// Google can list the old version for up to a minute after a release, so re-read before believing a mismatch.
async function settledState() {
  let state = await deploymentState();
  for (let attempt = 0; state.version !== live.version && attempt < 15; attempt++) { await wait(4000); state = await deploymentState(); }
  return state;
}
const isOwnerOnly = state => state.access === OWNER_ONLY.access && state.executeAs === OWNER_ONLY.executeAs;

function requireCleanMain() {
  if (git('branch', '--show-current') !== 'main') stop('Switch to main first. Releases are made from main only.');
  if (git('status', '--porcelain')) stop('Commit your changes first, so every release matches a commit.');
  git('fetch', '--quiet', 'origin', 'main');
  if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') stop('GitHub main has newer commits. Run: git pull --ff-only origin main');
}

async function look(url, files, name) {
  const result = await checkLiveApp({ url, clientSource: clientOf(files), screenshotDir: path.join(artifacts, name) });
  if (result.problems.length) stop(`The real-app check failed: ${result.problems.join('; ')}`);
  return result.data;
}

function compare(before, after) {
  const problems = dataProblems(before, after);
  if (problems.length) stop(`Training data check failed: ${problems.join('; ')}`);
  if (after.revision !== before.revision) say('Note: something was saved in Phoenix while this ran. Nothing was lost.');
}

async function putHead(files) {
  await google.putContent(files);
  if (sourceHash(await google.content()) !== sourceHash(files)) stop('Google did not store the uploaded files exactly.');
}

// Google's reply to the change is accurate, but later reads can flip between old and new
// for a minute. Require three matching reads in a row before going on.
async function pointPhone(version, description) {
  const reply = await google.pointDeployment(live.deploymentId, version, description);
  const state = phoneState(reply);
  if (state.version !== version) stop(`Google did not accept version ${version}.`);
  if (!isOwnerOnly(state)) stop(`Access is no longer owner-only (${state.access} / ${state.executeAs}).`);
  for (let matches = 0, attempt = 0; matches < 3; attempt++) {
    if (attempt === 40) stop(`Google still lists another version than ${version} after two minutes.`);
    await wait(3000);
    matches = (await deploymentState()).version === version ? matches + 1 : 0;
  }
}

// One retry, because Google can serve the previous page for a few seconds after a release.
async function lookLive(files) {
  try { return await look(execUrl(), files, 'live'); } catch { await wait(20_000); return look(execUrl(), files, 'live'); }
}

function recordAndPush(record) {
  fs.writeFileSync(liveFile, `${JSON.stringify({ deploymentId: live.deploymentId, ...record }, null, 2)}\n`);
  git('add', 'live.json');
  git('commit', '--quiet', '-m', `release: Phoenix version ${record.version} - ${record.description}`);
  try { git('push', '--quiet', 'origin', 'main'); } catch { stop(`Version ${record.version} IS live and recorded, but the push to GitHub failed. Push main; do not release again.`); }
  say('Recorded in live.json and pushed to main.');
}

async function status() {
  const state = await settledState(), local = readSource(path.join(root, 'src'));
  const [served, head] = await Promise.all([google.content(state.version), google.content()]);
  const pending = changedFiles(served, local), editor = changedFiles(served, head);
  say(`Live: version ${state.version} (${live.description}), ${isOwnerOnly(state) ? 'owner-only' : `ACCESS CHANGED: ${state.access}`}`);
  say(pending.length ? `src/ has unreleased changes in: ${pending.join(', ')}` : 'src/ is exactly what your phone runs.');
  if (editor.length) say(`The Apps Script editor differs from live in: ${editor.join(', ')}`);
  if (state.version !== live.version || sourceHash(served) !== live.sourceSha256) say('live.json does not match Google: someone released outside this tool.');
}

async function check() {
  const state = await settledState();
  const data = await look(execUrl(), await google.content(state.version), 'live');
  say(`Version ${state.version} works: all four screens open. ${Object.keys(data.sessions).length} workouts on record.`);
  say('Screenshots: .artifacts/live/');
}

async function ship(description, options) {
  if (!options.has('--bring-back-google')) stop('Phoenix moved to Cloudflare. Release with: npm run cloud -- deploy. The Google app stays frozen as a fallback.');
  if (!description) stop('Say what changed: npm run ship -- "what changed"');
  requireCleanMain();
  const local = readSource(path.join(root, 'src'));
  const state = await settledState();
  const [served, head, project] = await Promise.all([google.content(state.version), google.content(), google.project()]);
  if (!isOwnerOnly(state)) stop(`Live access is not owner-only (${state.access} / ${state.executeAs}).`);
  if (state.version !== live.version || sourceHash(served) !== live.sourceSha256) stop('Live is not the version in live.json: someone released outside this tool. Bring that code into src/ first.');
  if (changedFiles(head, served).length && changedFiles(head, local).length) {
    const dir = path.join(artifacts, 'editor-copy');
    fs.mkdirSync(dir, { recursive: true });
    for (const file of head) fs.writeFileSync(path.join(dir, `${file.name}.${{ SERVER_JS: 'gs', HTML: 'html', JSON: 'json' }[file.type]}`), file.source);
    if (!options.has('--discard-editor-changes')) stop('The Apps Script editor holds changes that are not in this repo. Saved to .artifacts/editor-copy/. Bring them into src/, or add --discard-editor-changes.');
  }
  const changed = changedFiles(served, local);
  if (!changed.length && !options.has('--force')) return say(`Nothing to release: version ${state.version} already matches src/.`);
  say(`Changing: ${changed.join(', ') || 'nothing (forced re-release)'}`);
  if (needsSheetBackup(changed)) {
    const id = options.get('--backup') || stop('Setup.gs or Config.gs changed, which can alter the Sheet. Copy the Phoenix Sheet first, then add --backup=<id of the copy>.');
    const problem = backupProblem(await driveFile(id), project.parentId);
    if (problem) stop(`The backup is not usable: ${problem}.`);
    say('Sheet backup confirmed.');
  }

  const [before] = await Promise.all([
    look(execUrl(), served, 'before'),
    run(['--test', ...fs.readdirSync(path.join(root, 'tests')).filter(name => name.endsWith('.test.mjs')).map(name => `tests/${name}`)]),
    run(['tools/browser-check.mjs'])
  ]);
  const baselineAt = Date.now();
  if (workoutInProgress(before) && !options.has('--during-workout')) stop('A workout is in progress in Phoenix. Release after it is finished, or add --during-workout.');
  say('Unit tests, phone-screen tests and the current live app all pass.');

  let phoneMoved = false;
  try {
    await putHead(local);
    await wait(Math.max(0, CACHE_MS - (Date.now() - baselineAt)));
    compare(before, await look(state.devUrl, local, 'candidate'));
    say('The new code works on Google with your real data. Your phone still has the old version.');
    const { versionNumber } = await google.createVersion(description);
    if (sourceHash(await google.content(versionNumber)) !== sourceHash(local)) stop('The saved version is not identical to src/.');
    phoneMoved = true;
    await pointPhone(versionNumber, description);
    compare(before, await lookLive(local));
    say(`Version ${versionNumber} is live and checked at the same address, still owner-only.`);
    recordAndPush({ version: versionNumber, previousVersion: state.version, description, releasedAt: new Date().toISOString(), sourceSha256: sourceHash(local) });
  } catch (error) {
    if (JSON.parse(fs.readFileSync(liveFile, 'utf8')).version !== live.version) throw error; // already live and checked; only the record or push failed
    console.error(`- Problem: ${error.message}`);
    try {
      if (phoneMoved) await pointPhone(state.version, live.description);
      await putHead(served);
    } catch (undo) {
      stop(`THE UNDO ALSO FAILED (${undo.message}). Your phone may be on the new version. Run: npm run live, then npm run rollback -- ${state.version}`);
    }
    stop(`Release undone. Your phone ${phoneMoved ? 'is back on' : 'never left'} version ${state.version}.`);
  }
}

async function rollback(target) {
  requireCleanMain();
  const version = Number(target || live.previousVersion);
  const state = await settledState();
  if (!Number.isInteger(version) || version < 1 || version === state.version) stop('Name an earlier version: npm run rollback -- 15');
  const files = await google.content(version);
  const description = `Rolled back from version ${state.version}`;
  await putHead(files);
  await pointPhone(version, description);
  await lookLive(files);
  say(`Version ${version} is live again and checked.`);
  recordAndPush({ version, previousVersion: state.version, description, releasedAt: new Date().toISOString(), sourceSha256: sourceHash(files) });
  const pending = changedFiles(files, readSource(path.join(root, 'src')));
  if (pending.length) say(`src/ still holds the newer code (${pending.join(', ')}). Fix it before the next ship.`);
}

const [command, ...rest] = process.argv.slice(2);
const options = new Map(rest.filter(arg => arg.startsWith('--')).map(arg => arg.split(/=(.*)/s).slice(0, 2)));
const words = rest.filter(arg => !arg.startsWith('--')).join(' ').trim();
const commands = { status, check, ship: () => ship(words, options), rollback: () => rollback(words) };
try {
  await (commands[command] || (() => stop('Use status, check, ship or rollback.')))();
} catch (error) {
  console.error(`STOPPED: ${error.message}`);
  process.exitCode = 1;
}
