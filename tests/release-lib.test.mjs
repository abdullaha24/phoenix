import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lib from '../tools/release-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = (name, source, type = 'SERVER_JS') => ({ name, type, source });
const call = name => new URLSearchParams({ request: JSON.stringify([name, '[]', null]) }).toString();

test('src holds exactly the files Google runs, with an owner-only manifest', () => {
  const files = lib.readSource(path.join(root, 'src'));
  assert.deepEqual(files.map(item => item.name).sort(), ['App', 'Client', 'Config', 'Domain', 'Index', 'Setup', 'Storage', 'Styles', 'appsscript']);
  assert.deepEqual(JSON.parse(files.find(item => item.name === 'appsscript').source).webapp, { access: 'MYSELF', executeAs: 'USER_DEPLOYING' });
});

test('a stray file in src stops a release', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phoenix-src-'));
  try {
    fs.writeFileSync(path.join(dir, 'notes.md'), 'x');
    assert.throws(() => lib.readSource(dir), /not an Apps Script file/);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test('source hash ignores file order and notices any content, name or type change', () => {
  const a = file('A', '1'), b = file('B', '2'), base = lib.sourceHash([a, b]);
  assert.equal(lib.sourceHash([b, a]), base);
  for (const other of [[a], [a, file('B', '3')], [a, file('C', '2')], [a, file('B', '2', 'HTML')]]) assert.notEqual(lib.sourceHash(other), base);
});

test('changed files include edits, additions and removals', () => {
  assert.deepEqual(lib.changedFiles([file('A', '1'), file('B', '1'), file('C', '1')], [file('A', '1'), file('B', '2'), file('D', '1')]), ['B', 'C', 'D']);
});

test('only schema-owning files require a Sheet backup', () => {
  assert.equal(lib.needsSheetBackup(['Client', 'Styles', 'App']), false);
  assert.equal(lib.needsSheetBackup(['Client', 'Setup']), true);
  assert.equal(lib.needsSheetBackup(['Config']), true);
});

test('a backup must be a fresh, separate Google Sheet', () => {
  const now = Date.parse('2026-01-02T00:00:00Z'), good = { id: 'copy', mimeType: 'application/vnd.google-apps.spreadsheet', createdTime: '2026-01-01T12:00:00Z', trashed: false };
  assert.equal(lib.backupProblem(good, 'live', now), '');
  assert.match(lib.backupProblem({ ...good, id: 'live' }, 'live', now), /live Sheet itself/);
  assert.match(lib.backupProblem({ ...good, trashed: true }, 'live', now), /trash/);
  assert.match(lib.backupProblem({ ...good, mimeType: 'text/plain' }, 'live', now), /not a Google Sheet/);
  assert.match(lib.backupProblem({ ...good, createdTime: '2025-12-30T00:00:00Z' }, 'live', now), /24 hours/);
});

test('the live check allows reads and blocks every write or unknown call', () => {
  for (const name of ['bootstrapApp', 'getHistory', 'previewWorkout']) assert.equal(lib.isReadOnlyCall(call(name)), true);
  for (const name of ['applyMutations', 'startSession', 'completeSession', 'setupProject', 'softDeleteSession']) assert.equal(lib.isReadOnlyCall(call(name)), false);
  for (const body of [null, '', 'request=broken', 'other=1']) assert.equal(lib.isReadOnlyCall(body), false);
});

test('served page comparison ignores comments Google strips but notices old code', () => {
  const source = '<script>\nconst a=1;\n// note\n  const b=2;\n</script>';
  assert.deepEqual(lib.missingClientLines(source, 'const a=1;\n\nconst b=2;'), []);
  assert.deepEqual(lib.missingClientLines(source, 'const a=1;\nconst b=1;'), ['const b=2;']);
});

test('training data comparison reports loss and accepts new logging', () => {
  const before = { revision: 5, sessions: { a: 6, b: 8 }, workouts: ['A', 'B'], exercises: 20, next: 'A', activeSince: '' };
  assert.deepEqual(lib.dataProblems(before, before), []);
  assert.deepEqual(lib.dataProblems(before, { ...before, revision: 6, next: 'B', sessions: { ...before.sessions, c: 3 } }), []);
  assert.match(lib.dataProblems(before, { ...before, sessions: { a: 6 } })[0], /workout is missing/);
  assert.match(lib.dataProblems(before, { ...before, sessions: { a: 5, b: 8 } })[0], /lost logged sets/);
  assert.match(lib.dataProblems(before, { ...before, workouts: ['A'] })[0], /planned workout/);
  assert.match(lib.dataProblems(before, { ...before, exercises: 19 })[0], /exercises/);
  assert.match(lib.dataProblems(before, { ...before, revision: 4 })[0], /backwards/);
  assert.match(lib.dataProblems(before, { ...before, next: 'B' })[0], /next workout/);
});

test('a snapshot carries counts and ids, not loads or health details', () => {
  const snapshot = lib.dataSnapshot({ revision: 1, workouts: [{ id: 'A', name: 'Day A' }], exercises: [{}], nextSession: { id: 'A' }, activeSession: null }, [{ id: 's', sets: [{ actualWeight: 70 }] }]);
  assert.deepEqual(snapshot, { revision: 1, sessions: { s: 1 }, workouts: ['A'], exercises: 1, next: 'A', activeSince: '' });
});

test('only a recently started workout blocks a release', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  assert.equal(lib.workoutInProgress({ activeSince: '2026-01-01T11:00:00Z' }, now), true);
  assert.equal(lib.workoutInProgress({ activeSince: '2025-12-30T11:00:00Z' }, now), false);
  assert.equal(lib.workoutInProgress({ activeSince: '' }, now), false);
});
