// Pure release rules, covered by tests/release-lib.test.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = { '.gs': 'SERVER_JS', '.html': 'HTML', '.json': 'JSON' };

export function readSource(dir) {
  return fs.readdirSync(dir).filter(name => !name.startsWith('.')).sort().map(name => {
    const extension = path.extname(name), type = TYPES[extension];
    if (!type || (extension === '.json' && name !== 'appsscript.json')) throw new Error(`src/${name} is not an Apps Script file.`);
    return { name: path.basename(name, extension), type, source: fs.readFileSync(path.join(dir, name), 'utf8') };
  });
}

const byKey = files => new Map(files.map(file => [`${file.type}:${file.name}`, file.source]));

export function sourceHash(files) {
  const hash = crypto.createHash('sha256');
  [...byKey(files)].sort(([a], [b]) => (a < b ? -1 : 1)).forEach(([key, source]) => hash.update(`${key}\0${source}\0`));
  return hash.digest('hex');
}

export function changedFiles(before, after) {
  const a = byKey(before), b = byKey(after);
  return [...new Set([...a.keys(), ...b.keys()])].filter(key => a.get(key) !== b.get(key)).map(key => key.split(':')[1]).sort();
}

// Setup.gs and Config.gs own the Sheet columns, seed programme and migration versions.
export const needsSheetBackup = changed => changed.some(name => name === 'Setup' || name === 'Config');

export function backupProblem(file, liveSheetId, now = Date.now()) {
  if (file.id === liveSheetId) return 'that is the live Sheet itself, not a copy';
  if (file.trashed) return 'that copy is in the trash';
  if (file.mimeType !== 'application/vnd.google-apps.spreadsheet') return 'that file is not a Google Sheet';
  if (now - Date.parse(file.createdTime) > 24 * 3600 * 1000) return 'that copy is more than 24 hours old';
  return '';
}

// The live check may only call read functions. Everything else is blocked before it reaches Google.
const READ_ONLY = new Set(['bootstrapApp', 'getHistory', 'previewWorkout']);
export function calledFunction(postData) {
  try { return JSON.parse(new URLSearchParams(postData || '').get('request'))[0]; } catch { return null; }
}
export const isReadOnlyCall = postData => READ_ONLY.has(calledFunction(postData));

// Google removes JavaScript comments when it serves a page, so compare the code lines only.
export function missingClientLines(source, served) {
  const lines = text => text.split('\n').map(line => line.trim());
  const present = new Set(lines(served));
  return lines(source.trim().replace(/^<script>/, '').replace(/<\/script>$/, ''))
    .filter(line => line && !line.includes('//') && !line.includes('/*') && !line.startsWith('*') && !present.has(line));
}

// Facts about the training data, compared before and after a release.
export function dataSnapshot(boot, history) {
  return {
    revision: boot.revision,
    sessions: Object.fromEntries(history.map(session => [session.id, (session.sets || []).length])),
    workouts: boot.workouts.map(workout => workout.id).sort(),
    exercises: boot.exercises.length,
    next: boot.nextSession?.id || '',
    activeSince: boot.activeSession?.startedAt || ''
  };
}

export function dataProblems(before, after) {
  const problems = [];
  for (const [id, sets] of Object.entries(before.sessions)) {
    if (!(id in after.sessions)) problems.push('a recorded workout is missing');
    else if (after.sessions[id] < sets) problems.push('a recorded workout lost logged sets');
  }
  if (before.workouts.some(id => !after.workouts.includes(id))) problems.push('a planned workout is missing');
  if (after.exercises < before.exercises) problems.push('exercises are missing');
  if (after.revision < before.revision) problems.push('the data revision went backwards');
  if (after.revision === before.revision && after.next !== before.next) problems.push('the next workout changed');
  return [...new Set(problems)];
}

export const workoutInProgress = (snapshot, now = Date.now()) =>
  Boolean(snapshot.activeSince) && now - Date.parse(snapshot.activeSince) < 4 * 3600 * 1000;
