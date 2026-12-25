import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function runtime(tables) {
  const context = vm.createContext({
    console, Date, JSON, Math, Number, String, Boolean, Array, Object, Error,
    Utilities: { getUuid: (() => { let id = 0; return () => `uuid-${++id}`; })() }
  });
  for (const file of ['Config.gs', 'Domain.gs', 'Setup.gs', 'Storage.gs', 'App.gs']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  const writes = [];
  const request = { tables, meta: null };
  context.withWriteLock_ = callback => callback();
  context.requestContext_ = () => request;
  context.contextRecords_ = (_request, name) => tables[name] || (tables[name] = []);
  context.contextMeta_ = () => ({ [context.PHOENIX.APP_REVISION_KEY]: String(tables.__revision || 1) });
  context.bumpContextRevision_ = () => (tables.__revision = Number(tables.__revision || 1) + 1);
  context.writeChangedRows_ = (_request, name, rows) => {
    writes.push({ name, rows: rows.map(row => ({ ...row })) });
    if (name === context.PHOENIX.SHEETS.IDEMPOTENCY) tables[name].push(...rows);
  };
  return { context, writes };
}

function baseTables() {
  return {
    Templates: [{
      id: 'strength-a', kind: 'strength', name: 'Strength A', version: 3,
      itemsJson: JSON.stringify([{ slotId: 'a-1', exerciseId: 'bench', role: 'primary', policy: 'double-progression', startWeight: 20, sets: 2, repMin: 5, repMax: 5 }]),
      __rowNumber: 2
    }],
    Exercises: [{ id: 'bench', name: 'Bench', increment: 5, weightConvention: 'barbell-total', measureUnit: 'reps', movementFamily: 'horizontal-push', __rowNumber: 2 }],
    ExerciseState: [
      { exerciseId: 'bench', stateKey: 'bench|primary|double-progression', role: 'primary', policy: 'double-progression', phase: 'build', workingWeight: 20, lastSessionId: 'keep', __rowNumber: 2 },
      { exerciseId: 'row', stateKey: 'row|secondary|double-progression', role: 'secondary', policy: 'double-progression', phase: 'build', workingWeight: 30, lastSessionId: 'untouched', __rowNumber: 3 }
    ],
    Audit: [],
    Idempotency: []
  };
}

test('unchanged starting weight is a true no-op', () => {
  const tables = baseTables();
  const { context, writes } = runtime(tables);
  const result = context.applyMutations({ clientId: 'phone', operations: [{
    opId: 'weight-same', type: 'STARTING_WEIGHT_SET', entityType: 'workout', entityId: 'strength-a', baseVersion: 3,
    payload: { workoutId: 'strength-a', slotId: 'a-1', weight: 20 }
  }] });

  assert.equal(result.revision, 1);
  assert.deepEqual(Array.from(result.ackedOpIds), ['weight-same']);
  assert.equal(result.results[0].changed, false);
  assert.equal(tables.ExerciseState[0].phase, 'build');
  assert.equal(tables.ExerciseState[0].lastSessionId, 'keep');
  assert.equal(writes.some(write => write.name === 'Templates'), false);
  assert.equal(writes.some(write => write.name === 'ExerciseState'), false);
  assert.equal(writes.some(write => write.name === 'Audit'), false);
});

test('changed starting weight rounds once and touches only its slot and state', () => {
  const tables = baseTables();
  const { context, writes } = runtime(tables);
  const result = context.applyMutations({ clientId: 'phone', operations: [{
    opId: 'weight-change', type: 'STARTING_WEIGHT_SET', entityType: 'workout', entityId: 'strength-a', baseVersion: 3,
    payload: { workoutId: 'strength-a', slotId: 'a-1', weight: 27 }
  }] });

  assert.equal(result.revision, 2);
  assert.equal(result.results[0].changed, true);
  assert.equal(result.results[0].entityVersion, 4);
  assert.equal(JSON.parse(tables.Templates[0].itemsJson)[0].startWeight, 25);
  assert.equal(tables.ExerciseState[0].workingWeight, 25);
  assert.equal(tables.ExerciseState[0].phase, 'calibration');
  assert.equal(tables.ExerciseState[1].workingWeight, 30);
  assert.equal(tables.ExerciseState[1].lastSessionId, 'untouched');
  assert.equal(writes.find(write => write.name === 'Templates').rows.length, 1);
  assert.equal(writes.find(write => write.name === 'ExerciseState').rows.length, 1);
  assert.equal(writes.find(write => write.name === 'Audit').rows.length, 1);
});

test('workout update no-op does not bump its entity or app revision', () => {
  const tables = baseTables();
  const { context, writes } = runtime(tables);
  const items = JSON.parse(tables.Templates[0].itemsJson);
  const result = context.applyMutations({ operations: [{
    opId: 'workout-same', type: 'WORKOUT_UPDATE', entityType: 'workout', entityId: 'strength-a', baseVersion: 3,
    payload: { name: 'Strength A', kind: 'strength', items }
  }] });
  assert.equal(result.results[0].changed, false);
  assert.equal(result.revision, 1);
  assert.equal(tables.Templates[0].version, 3);
  assert.equal(writes.some(write => write.name === 'Templates'), false);
  assert.equal(writes.some(write => write.name === 'Audit'), false);
});

test('entity version conflict is returned without applying or acknowledging the operation', () => {
  const tables = baseTables();
  const { context, writes } = runtime(tables);
  const result = context.applyMutations({ operations: [{
    opId: 'stale', type: 'WORKOUT_ARCHIVE', entityType: 'workout', entityId: 'strength-a', baseVersion: 2, payload: {}
  }] });
  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].actualVersion, 3);
  assert.deepEqual(Array.from(result.ackedOpIds), []);
  assert.equal(tables.Templates[0].archivedAt, undefined);
  assert.equal(writes.every(write => write.name === 'Idempotency'), true);
  assert.equal(writes.at(-1).rows[0].status, 'conflict');
});

test('replayed operation returns its stored result without applying a second write', () => {
  const tables = baseTables();
  tables.Idempotency.push({ key: 'already', resultJson: JSON.stringify({ opId: 'already', changed: true, entityVersion: 4, patch: { type: 'workout' }, revision: 2 }) });
  const { context, writes } = runtime(tables);
  const result = context.applyMutations({ operations: [{
    opId: 'already', type: 'WORKOUT_ARCHIVE', entityType: 'workout', entityId: 'strength-a', baseVersion: 3, payload: {}
  }] });
  assert.equal(result.results[0].entityVersion, 4);
  assert.equal(tables.Templates[0].archivedAt, undefined);
  assert.equal(writes.length, 0);
});

test('mutation journal is pending before entity writes and applied after them',()=>{
  const tables=baseTables();const {context,writes}=runtime(tables);context.applyMutations({clientId:'phone',operations:[{opId:'journalled',type:'STARTING_WEIGHT_SET',entityType:'workout',entityId:'strength-a',baseVersion:3,payload:{workoutId:'strength-a',slotId:'a-1',weight:25}}]});
  assert.equal(writes[0].name,'Idempotency');assert.equal(writes[0].rows[0].status,'pending');
  const applied=writes.findLast(write=>write.name==='Idempotency');assert.equal(applied.rows[0].status,'applied');
  assert.ok(writes.findIndex(write=>write.name==='Templates')>0);
});
