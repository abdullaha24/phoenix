import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { build } from '../tools/cloud.mjs';
import { createCalls } from '../cloud/calls.mjs';
import { insertStatement, load, runOnSheet, schemaSql } from '../cloud/sheet.mjs';
import { missingWorkouts } from '../tools/cloud-import.mjs';
import { fakeD1 } from './fake-d1.mjs';

build();
const today = await import('../.cloud/server.mjs?reference'), cloud = await import('../.cloud/server.mjs');
const TABLES = cloud.PHOENIX.HEADERS;
const plain = value => JSON.parse(JSON.stringify(value ?? null));
const sameEverywhere = work => { let n = 0; const old = globalThis.crypto.randomUUID; globalThis.crypto.randomUUID = () => `id-${Date.now()}-${n++}`; const done = () => { globalThis.crypto.randomUUID = old; }; let result; try { result = work(); } catch (error) { done(); throw error; } if (result?.then) return result.finally(done); done(); return result; };

function seed() {
  const at = '2026-01-01T06:00:00.000Z', rows = Object.fromEntries(Object.keys(TABLES).map(name => [name, []]));
  rows.Exercises = today.functions.seedExercises_(); rows.Templates = today.functions.seedTemplates_();
  rows.RotationEntries = rows.Templates.filter(row => row.kind === 'strength').map((row, i) => ({ id: `rotation-${i}`, workoutId: row.id, position: i, active: true, version: 1, updatedAt: at }));
  rows.Meta = [['installedProgramRevision', cloud.PHOENIX.PROGRAM_REVISION], ['schemaVersion', 3], ['rotationIndex', 0], ['rotationVersion', 1], ['appRevision', 1], ['activeSessionId', '']].map(([key, value]) => ({ key, value }));
  rows.Settings = [{ key: 'theme', valueJson: '"dark"', updatedAt: at }];
  return Object.fromEntries(Object.entries(rows).map(([name, list]) => [name, list.map(row => TABLES[name].map(column => row[column] ?? ''))]));
}
async function online(rows) {
  const db = fakeD1();
  await db.batch(schemaSql(TABLES).map(sql => db.prepare(sql)));
  const inserts = Object.entries(rows).flatMap(([name, list]) => list.map(row => insertStatement(db, name, TABLES[name], row)));
  while (inserts.length) await db.batch(inserts.splice(0, 500));
  return { db, call: createCalls(cloud).call };
}
async function stored(db) { return (await load(db, TABLES, Object.fromEntries(Object.keys(TABLES).map(name => [name, { sql: `SELECT * FROM ${name} ORDER BY _row` }])))).grids; }

// Today's app: every table in memory, code as it runs on Google.
function reference(rows) {
  const loaded = { grids: Object.fromEntries(Object.entries(rows).map(([name, list]) => [name, { rows: list.map(row => row.slice()) }])) };
  const content = () => Object.fromEntries(Object.entries(loaded.grids).map(([name, grid]) => [name, grid.rows.filter(row => row.some(cell => cell !== ''))]));
  return { content, call(method, payload) {
    const before = Object.fromEntries(Object.entries(loaded.grids).map(([name, grid]) => [name, grid.rows.map(row => row.slice())]));
    try { return runOnSheet(TABLES, loaded, () => today.functions[method](payload === undefined ? undefined : structuredClone(payload))); } catch (error) {
      for (const [name, list] of Object.entries(before)) loaded.grids[name].rows = list; // a refused request saves nothing online either
      throw error;
    }
  } };
}

test('months of training give the same answers and the same records as the current app', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-02T06:00:00Z') });
  try {
    let random = 7; const chance = () => (random = (random * 16807) % 2147483647) / 2147483647, pick = list => list[Math.floor(chance() * list.length)];
    const rows = seed(), now = reference(rows), next = await online(rows);
    let boot, key = 0, steps = 0, refused = 0;
    const settle = result => (result.status === 'fulfilled' ? { ok: plain(result.value) } : { error: result.reason.message, code: result.reason.code });
    async function both(method, payload) {
      mock.timers.tick(1000); steps++;
      const [expected] = await Promise.allSettled([(async () => sameEverywhere(() => now.call(method, payload)))()]);
      const [actual] = await Promise.allSettled([sameEverywhere(() => next.call(next.db, method, payload))]);
      const a = settle(expected), b = settle(actual); if (b.ok) b.ok = b.ok.result;
      if (method === 'bootstrapApp' && b.ok) { const log = plain((await next.call(next.db, 'getLog')).result); Object.assign(b.ok, log); // the online log leaves out what no screen shows
        for (const part of ['recentHistory', 'deletedHistory']) { a.ok[part].forEach(session => { session.prescription = []; session.draft = null; }); a.ok[part].sort((x, y) => (x.id < y.id ? -1 : 1)); b.ok[part].sort((x, y) => (x.id < y.id ? -1 : 1)); }
        delete a.ok.programIntroCompleted; }
      if (b.error && !b.code) throw actual.reason;
      assert.deepEqual(b, a, `${method} (step ${steps}) answered differently`);
      if (a.error) refused++;
      return a.ok;
    }
    async function sameRecords(when) {
      const expected = now.content(), actual = await stored(next.db);
      const tidy = (name, list) => { const text = plain(list).map(row => JSON.stringify(row)); return ['SetLogs', 'CardioLogs', 'Sessions', 'Idempotency', 'Audit'].includes(name) ? text.sort() : text; };
      const sessions = name => row => { if (name === 'Audit') { const copy = row.slice(); if (['soft-delete', 'restore'].includes(copy[3])) for (const c of [4, 5]) { const value = JSON.parse(copy[c]); copy[c] = value; } return copy; } return row; };
      for (const name of Object.keys(TABLES)) assert.deepEqual(tidy(name, actual[name].rows.map(sessions(name))), tidy(name, expected[name].map(sessions(name))), `${name} differs after ${when}`);
    }
    const fresh = async () => (boot = await both('bootstrapApp'));
    const op = (type, entityType, entityId, baseVersion, payload) => ({ opId: `op-${++key}`, type, entityType, entityId, baseVersion, payload });
    const mutate = (...operations) => both('applyMutations', { clientId: 'phone', operations });

    await fresh();
    for (let day = 0; day < 75; day++) {
      mock.timers.tick(36 * 3600_000);
// Every other day the workout starts on the phone and is sent later, once with the reply lost.
      const next = boot.nextSession, local = day % 2 ? { id: `phone-${day}`, templateId: next.id, templateName: next.name, kind: next.kind, startedAt: new Date(Date.now() - 3600_000).toISOString(), prescription: boot.nextPrescription, entityVersion: 1 } : null;
      const start = local && op('SESSION_START', 'session', local.id, 0, { session: local, rotationEntryId: next.rotationEntryId });
      const startKey = `start-${day}`, started = local ? null : await both('startSession', { idempotencyKey: startKey, expectedRevision: boot.revision });
      if (local) { await mutate(start); if (day % 3 === 0) await mutate(start); if (day % 5 === 0) await mutate({ ...start, opId: `again-${day}` }); }
      if (day % 9 === 0 && !local) await both('startSession', { idempotencyKey: startKey, expectedRevision: boot.revision }); // the reply was lost, the phone asks again
      let session = started?.session, version = session?.entityVersion;
      if (local) { session = local; version = 1; }
      const draft = { sessionId: session.id, kind: session.kind, exercises: structuredClone(session.prescription), postCardio: { confirmed: false } };
      if (day % 5 === 2 && draft.exercises.length) {
        const ex = pick(draft.exercises), change = { sessionId: session.id, sessionExerciseId: ex.sessionExerciseId, setCount: ex.sets.length + (day % 2 ? 1 : 0), repMin: 6, repMax: 10, weight: 20 + 5 * Math.floor(chance() * 4), todayOnly: day % 10 === 2 };
        const reply = await mutate(op('ACTIVE_PRESCRIPTION_SET', 'session', session.id, version, change));
        if (reply?.patches?.[0]?.active) { session = reply.patches[0].active.session; version = session.entityVersion; draft.exercises = structuredClone(session.prescription); }
      }
      if (day % 13 === 5) { await both('discardSession', { sessionId: session.id, idempotencyKey: `discard-${day}`, expectedRevision: (await fresh()).revision }); await fresh(); continue; }
      for (const ex of draft.exercises) for (const set of ex.sets) {
        if (chance() < 0.08) continue;
        const reps = Math.max(0, Number(set.plannedReps) + Math.floor(chance() * 4) - 1);
        Object.assign(set, { status: 'complete', attemptStatus: 'logged', actualReps: reps, actualValue: reps, actualWeight: set.plannedWeight === '' ? 0 : set.plannedWeight, rir: chance() < 0.5 ? '' : Math.floor(chance() * 4) });
      }
      const saved = await mutate(op('ACTIVE_DRAFT_CHECKPOINT', 'session', session.id, version, { sessionId: session.id, draft }));
      version = saved.results[0].entityVersion;
      if (day % 7 === 3) await mutate(op('ACTIVE_DRAFT_CHECKPOINT', 'session', session.id, version - 1, { sessionId: session.id, draft: {} })); // an old phone tab
      const finish = { sessionId: session.id, idempotencyKey: `finish-${day}`, status: day % 11 === 4 ? 'incomplete' : 'complete', earlyFinishConfirmed: true, expectedEntityVersion: version, exercises: draft.exercises.map(ex => ({ ...ex, symptomResponse: chance() < 0.04 ? { during: 6 } : {} })), postCardio: day % 3 ? null : { activity: 'Treadmill', durationMinutes: 8, effort: 'easy' } };
      if (session.kind === 'strength') { assert.ok(await both('completeSession', finish)); if (day % 6 === 1) await both('completeSession', finish); }
      await fresh();
      const strength = boot.rotation.filter(row => row.kind === 'strength');
      if (day % 4 === 1) { const workout = pick(strength), slot = pick(workout.items); await mutate(op('STARTING_WEIGHT_SET', 'workout', workout.id, workout.version, { workoutId: workout.id, slotId: slot.slotId, weight: 10 + 5 * Math.floor(chance() * 10) })); }
      if (day % 8 === 6) { const workout = pick(strength), items = structuredClone(workout.items); items[0].sets = 2 + Math.floor(chance() * 3); items[items.length - 1].increment = pick([1, 2.5, 10]); await mutate(op('WORKOUT_UPDATE', 'workout', workout.id, workout.version, { items })); }
      if (day % 15 === 7) { await fresh(); await mutate(op('ROTATION_REPLACE', 'rotation', 'rotation', boot.rotationVersion, { entries: boot.rotationEntries.slice().reverse().map(({ id, workoutId }) => ({ id, workoutId })) })); }
      if (day % 16 === 9) await mutate(op('EXERCISE_CREATE', 'exercise', `made-${day}`, 0, { id: `made-${day}`, name: `Made ${day}`, movementFamily: 'hinge', equipment: 'cable', weightConvention: 'stack-total', increment: 2.5 }));
      if (day % 10 === 8) {
        await fresh(); const old = pick(boot.recentHistory.filter(row => row.sets.length));
        await both('correctSession', { sessionId: old.id, idempotencyKey: `fix-${day}`, expectedRevision: boot.revision, sets: old.sets.map((set, i) => (i ? set : { ...set, actualValue: 5, actualReps: 5 })) });
      }
      if (day % 12 === 10) { await fresh(); const old = pick(boot.recentHistory); await both('softDeleteSession', { sessionId: old.id, idempotencyKey: `delete-${day}`, expectedRevision: boot.revision }); }
      if (day % 24 === 11) { await fresh(); if (boot.deletedHistory[0]) await both('restoreSession', { sessionId: boot.deletedHistory[0].id, idempotencyKey: `restore-${day}`, expectedRevision: boot.revision }); }
      if (day % 9 === 2) { await fresh(); await both('updateSettings', { theme: day % 2 ? 'dark' : 'light', expectedRevision: boot.revision }); await both('updateSettings', { theme: 'dark', expectedRevision: 1 }); }
      await fresh(); await both('previewWorkout', { workoutId: pick(boot.workouts).id });
      if (day % 5 === 0) await sameRecords(`day ${day}`);
    }
    await sameRecords('the last day');
    assert.ok(steps > 500 && refused > 5, `only ${steps} steps and ${refused} refusals were compared`);
  } finally { mock.timers.reset(); }
});

test('a workout\'s own weight step is used when it finishes, and again when history is replayed', async () => {
  const { db, call } = await online(seed()), boot = async () => (await call(db, 'bootstrapApp')).result;
  await boot(); let now = await boot(); const workout = now.nextSession, items = structuredClone(workout.items);
  items[0].increment = 7.5;
  await call(db, 'applyMutations', { operations: [{ opId: 'step', type: 'WORKOUT_UPDATE', entityType: 'workout', entityId: workout.id, baseVersion: workout.version, payload: { items } }] });
  now = await boot(); const { session } = (await call(db, 'startSession', { idempotencyKey: 'start', expectedRevision: now.revision })).result, planned = session.prescription[0].sets[0].plannedWeight;
  const exercises = structuredClone(session.prescription); for (const ex of exercises) { ex.increment = 99; for (const set of ex.sets) Object.assign(set, { status: 'complete', attemptStatus: 'logged', actualReps: ex.repMax, actualValue: ex.repMax, actualWeight: set.plannedWeight }); }
  await call(db, 'completeSession', { sessionId: session.id, idempotencyKey: 'finish', status: 'complete', expectedRevision: now.revision + 1, exercises });
  const weights = async () => (await call(db, 'previewWorkout', { workoutId: workout.id })).result.prescription.map(ex => ex.sets[0].plannedWeight), done = await weights();
  assert.equal(done[0], planned + 7.5); assert.ok(done.every((weight, i) => weight - session.prescription[i].sets[0].plannedWeight < 20), 'the phone cannot choose the step');
  now = { ...await boot(), ...(await call(db, 'getLog')).result };
  await call(db, 'correctSession', { sessionId: session.id, idempotencyKey: 'same', expectedRevision: now.revision, sets: now.recentHistory[0].sets });
  assert.deepEqual(await weights(), done, 'editing an old workout must not lose the step');
});

test('two devices saving at the same moment never overwrite each other, and a broken save leaves nothing behind', async () => {
  const { db, call } = await online(seed());
  await call(db, 'bootstrapApp');
  const boot = (await call(db, 'bootstrapApp')).result, workout = boot.rotation[0], [first, second] = workout.items;
  const change = (id, slot, weight, version) => call(db, 'applyMutations', { operations: [{ opId: id, type: 'STARTING_WEIGHT_SET', entityType: 'workout', entityId: workout.id, baseVersion: version, payload: { workoutId: workout.id, slotId: slot.slotId, weight } }] });
  // The second device saves after the first has loaded but before it writes.
  let raced = false;
  db.beforeBatch = async statements => { if (raced || !statements[0].sql.startsWith('UPDATE _state')) return; raced = true; await change('race-2', second, 35, workout.version); };
  const done = await change('race-1', first, 40, workout.version);
  assert.ok(raced); assert.equal(done.result.conflicts.length, 1, 'the slower device is told, instead of silently overwriting');
  const after = (await call(db, 'bootstrapApp')).result;
  assert.equal(after.rotation[0].items[1].startWeight, 35);

  db.beforeBatch = async statements => { if (statements[0].sql.startsWith('UPDATE _state')) { db.beforeBatch = null; statements.push(db.prepare('INSERT INTO missing VALUES (1)')); } };
  await assert.rejects(change('broken', second, 55, after.rotation[0].version));
  assert.deepEqual(plain((await call(db, 'bootstrapApp')).result.rotation), plain(after.rotation));
  // The phone sends it again with the same id, and it is saved once.
  assert.equal((await change('broken', second, 55, after.rotation[0].version)).result.results[0].changed, true);
  const again = await change('broken', second, 55, after.rotation[0].version);
  assert.equal(again.result.revision, (await call(db, 'bootstrapApp')).result.revision);
});

test('unknown requests are refused', async () => {
  const { db, call } = await online(seed());
  for (const name of ['setMeta_', 'constructor', 'toString', 'setupProject', 'replaceRecords_']) await assert.rejects(call(db, name), /does not know/);
});

test('copying the old Sheet again can never erase a workout logged in the new app', () => {
  assert.equal(missingWorkouts(['a', 'b'], ['a', 'b', 'c']), 0);
  assert.equal(missingWorkouts(['a', 'b', 'new'], ['a', 'b']), 1);
});

test('a workout started without signal is saved later, and never silently replaces logged work', async () => {
  const { db, call } = await online(seed());
  const boot = (await call(db, 'bootstrapApp')).result, next = boot.nextSession;
  const begin = (id, more) => ({ opId: `start-${id}`, type: 'SESSION_START', entityType: 'session', entityId: id, baseVersion: 0, payload: { rotationEntryId: next.rotationEntryId, session: { id, templateId: next.id, templateName: next.name, kind: next.kind, startedAt: '2026-01-05T10:00:00.000Z', prescription: boot.nextPrescription }, ...more } });
  const draft = (id, version, logged) => { const exercises = structuredClone(plain(boot.nextPrescription)); if (logged) Object.assign(exercises[0].sets[0], { attemptStatus: 'logged', status: 'complete', actualValue: 5, actualReps: 5 }); return { opId: `draft-${id}`, type: 'ACTIVE_DRAFT_CHECKPOINT', entityType: 'session', entityId: id, baseVersion: version, payload: { sessionId: id, draft: { sessionId: id, exercises } } }; };
  const send = async (...operations) => plain((await call(db, 'applyMutations', { operations })).result);
  const active = async () => plain((await call(db, 'bootstrapApp')).result.activeSession);

  assert.deepEqual((await send(begin('empty'), draft('empty', 1, false))).conflicts, []); // start and sets arrive together
  assert.equal((await active()).startedAt, '2026-01-05T10:00:00.000Z');
  assert.deepEqual((await send(begin('phone'), draft('phone', 1, true))).conflicts, []); // nothing was logged in the other one
  assert.equal((await active()).id, 'phone'); assert.equal((await active()).draft.exercises[0].sets[0].actualValue, 5);

  const refused = await send(begin('laptop'), draft('laptop', 1, true));
  assert.equal(refused.conflicts[0].opId, 'start-laptop'); assert.equal((await active()).id, 'phone', 'the workout with logged sets is untouched');
  assert.deepEqual((await send(begin('laptop', { replaceActive: true }), draft('laptop', 1, true))).conflicts, []); // he chose this one
  assert.equal((await active()).id, 'laptop');
  await assert.rejects(send({ ...begin('bad'), payload: { session: { templateId: next.id, kind: 'strength', prescription: [] } } }), /no exercises/);
});
